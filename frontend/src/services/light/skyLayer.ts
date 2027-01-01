import { type CustomLayerInterface, type Map, MercatorCoordinate } from 'maplibre-gl'
import { MERCATOR_PER_METRE, POSITION_MAX, toPositionSteps, viewRays } from '../camera'
import type { Lighting } from '../daylight'
import { createProgram } from '../webgl'
import { createHazeSetter, hazeSource } from './lightShader'

// Map layer that darkens the aerial photo below it and covers it with snow and haze, and draws the
// clouds, stars and moon above the horizon. MapLibre draws the sky itself. On a clear day this
// layer costs nothing.

const MIN_REACH = 300 // metres; close to the ground, fog does not get thicker than this
const MAX_FRAME_MS = 50 // after standing still, the clouds continue from where they were
const CLOUD_SPEED = 0.006 // per second
const SHADE_SIZE = 0.02 // in web mercator 0..1: 800 km, well past the horizon

/** What is being drawn: the first two lie on the ground. */
const PART = { shade: 0, cover: 1, sky: 2 }
const partSource = `const int SHADE = ${PART.shade}, COVER = ${PART.cover}, SKY = ${PART.sky};`

const vertexSource = `#version 300 es
${partSource}
uniform mat4 u_matrix; // takes position steps
uniform highp int u_part;
out vec2 v_screen;
void main() {
  int i = gl_VertexID;
  v_screen = vec2(i == 1 || i == 2 || i == 4 ? 1.0 : -1.0, i == 2 || i == 4 || i == 5 ? 1.0 : -1.0);
  // The shade lies flat on the ground, so that it ends at the horizon exactly where the map does.
  gl_Position = u_part != SKY
    ? u_matrix * vec4((v_screen * 0.5 + 0.5) * ${POSITION_MAX}.0, 0.0, 1.0)
    : vec4(v_screen, 0.0, 1.0);
}`

const fragmentSource = `#version 300 es
precision highp float;
${partSource}
${hazeSource}
uniform mat3 u_rays;
uniform vec3 u_light;
uniform float u_stars;
uniform float u_clouds;
uniform float u_drift;
uniform float u_snow;
uniform highp int u_part;
in vec2 v_screen;
out vec4 colour;

// In the south-east, like the light on walls and trees, and low enough to come into view.
const vec3 MOON = normalize(vec3(0.7, 0.7, 0.1));
const float MOON_RADIUS = 0.011;
const float CELL = 0.022; // radians; one star in each

vec3 random(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}

float noise(vec3 p) {
  vec3 cell = floor(p);
  vec3 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  // Each layer of the grid takes its random numbers from another place.
  vec2 low = cell.xy + 37.0 * cell.z + 500.0;
  vec2 high = low + 37.0;
  vec4 corners = vec4(random(low).x, random(low + vec2(1.0, 0.0)).x, random(low + vec2(0.0, 1.0)).x, random(low + 1.0).x);
  vec4 others = vec4(random(high).x, random(high + vec2(1.0, 0.0)).x, random(high + vec2(0.0, 1.0)).x, random(high + 1.0).x);
  vec4 level = mix(corners, others, t.z);
  return mix(mix(level.x, level.y, t.x), mix(level.z, level.w, t.x), t.y);
}

/** Colour and cover of the clouds, flatter than they are wide. */
vec4 cloudsAt(vec3 ray) {
  vec3 p = ray * vec3(7.0, 7.0, 26.0) + vec3(u_drift, 0.0, 0.0);
  float thick = 0.5 * noise(p) + 0.27 * noise(p * 2.1 + 5.0) + 0.15 * noise(p * 4.3 + 9.0) + 0.08 * noise(p * 8.7);
  float threshold = mix(0.75, 0.15, u_clouds);
  float cover = smoothstep(threshold, threshold + 0.2, thick);
  // White where the sun gets through, darker where they are thick.
  vec3 white = u_light * mix(0.99, 0.84, u_clouds);
  vec3 colour = white * (1.0 - 0.3 * smoothstep(threshold + 0.1, threshold + 0.5, thick));
  return vec4(colour, cover * 0.9 * smoothstep(0.005, 0.05, ray.z) * (1.0 - u_haze.a));
}

void main() {
  vec3 ray = normalize(u_rays * vec3(v_screen, 1.0)); // east, south, up
  float pixel = length(dFdx(ray)); // radians
  if (u_part == SHADE) {
    colour = vec4(u_light, 1.0); // multiplies what is there
    return;
  }
  if (u_part == COVER) {
    float haze = hazeHere();
    float snow = 0.6 * u_snow; // the photo has to stay readable
    colour = vec4(mix(vec3(0.9, 0.925, 0.96) * u_light * snow, u_haze.rgb, haze), mix(snow, 1.0, haze));
    return;
  }
  if (ray.z < 0.0) {
    colour = vec4(0.0);
    return;
  }
  vec2 place = vec2(atan(ray.x, -ray.y), asin(clamp(ray.z, -1.0, 1.0)));
  vec2 cell = floor(place / CELL);
  vec3 own = random(cell + 500.0);
  float away = length(place - (cell + 0.15 + 0.7 * own.xy) * CELL);
  float star = smoothstep(1.4, 0.4, away / pixel) * own.z * own.z * smoothstep(0.01, 0.09, place.y);

  float fromMoon = acos(clamp(dot(ray, MOON), -1.0, 1.0));
  float disc = smoothstep(MOON_RADIUS + pixel, MOON_RADIUS - pixel, fromMoon);
  float seas = 0.12 * sin(place.x * 420.0 + 1.0) * sin(place.y * 510.0);
  vec3 moon = vec3(0.95, 0.93, 0.85) * (0.9 + seas) * disc + vec3(0.3, 0.34, 0.42) * exp(-fromMoon / 0.035) * 0.6;
  colour = vec4((vec3(0.9, 0.94, 1.0) * star * (1.0 - disc) + moon) * u_stars, 0.0); // adds to the sky
  if (u_clouds > 0.0) {
    vec4 cloud = cloudsAt(ray);
    colour = vec4(mix(colour.rgb, cloud.rgb, cloud.a), cloud.a);
  }
}`

export function createSkyLayer(lighting: Lighting): CustomLayerInterface {
  let map: Map
  let drift = 0
  let lastFrame = 0
  let parts: ReturnType<typeof prepare> | undefined

  return {
    id: 'sky',
    type: 'custom',
    renderingMode: '2d',

    onAdd(owner, gl) {
      map = owner
      // MapLibre skips onRemove when the style is switched; then the program is still there.
      parts ??= prepare(gl as WebGL2RenderingContext)
    },

    onRemove(_map, gl) {
      if (!parts) return
      gl.deleteProgram(parts.program)
      ;(gl as WebGL2RenderingContext).deleteVertexArray(parts.vertexArray)
      parts = undefined
    },

    render(context, { defaultProjectionData }) {
      // On behalf of all layers, as this one is always there.
      if (lighting.isChanging) map.triggerRepaint()
      const gl = context as WebGL2RenderingContext
      const { x, y } = MercatorCoordinate.fromLngLat(map.getCenter())
      const m = defaultProjectionData.mainMatrix
      // Distance to the map centre, as w on the screen
      lighting.reach = Math.max(
        m[3] * x + m[7] * y + m[15],
        MIN_REACH * MERCATOR_PER_METRE * Math.hypot(m[3], m[7], m[11]),
      )
      const now = performance.now()
      drift += (Math.min(now - lastFrame, MAX_FRAME_MS) / 1000) * CLOUD_SPEED
      lastFrame = now

      const light = lighting.light
      const { colour, stars, clouds, snow, fog } = light
      const isShaded = colour.some((value) => value < 1)
      const isCovered = snow > 0 || fog > 0
      const hasSky = stars > 0 || clouds > 0
      if (!parts || !(isShaded || isCovered || hasSky)) return
      gl.useProgram(parts.program)
      gl.uniformMatrix3fv(parts.rays, false, viewRays(defaultProjectionData.mainMatrix))
      const area = new Float64Array([x - SHADE_SIZE / 2, y - SHADE_SIZE / 2, SHADE_SIZE, SHADE_SIZE])
      const matrix = toPositionSteps(defaultProjectionData.mainMatrix, area, MERCATOR_PER_METRE)
      gl.uniformMatrix4fv(parts.matrix, false, new Float32Array(matrix))
      gl.uniform3fv(parts.light, colour)
      gl.uniform1f(parts.stars, stars)
      gl.uniform1f(parts.clouds, clouds)
      gl.uniform1f(parts.drift, drift)
      gl.uniform1f(parts.snow, snow)
      parts.setHaze(light)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.STENCIL_TEST)
      gl.disable(gl.CULL_FACE)
      gl.enable(gl.BLEND)
      gl.blendEquation(gl.FUNC_ADD)
      gl.bindVertexArray(parts.vertexArray)
      const drawPart = (part: number) => {
        gl.uniform1i(parts!.part, part)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
      }
      gl.blendFunc(gl.DST_COLOR, gl.ZERO)
      if (isShaded) drawPart(PART.shade)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      if (isCovered) drawPart(PART.cover)
      if (hasSky) drawPart(PART.sky)
      gl.bindVertexArray(null)
    },
  }
}

function prepare(gl: WebGL2RenderingContext) {
  const program = createProgram(gl, 'Sky', vertexSource, fragmentSource)
  return {
    program,
    vertexArray: gl.createVertexArray(), // empty: the corners are worked out in the shader
    matrix: gl.getUniformLocation(program, 'u_matrix'),
    rays: gl.getUniformLocation(program, 'u_rays'),
    light: gl.getUniformLocation(program, 'u_light'),
    stars: gl.getUniformLocation(program, 'u_stars'),
    clouds: gl.getUniformLocation(program, 'u_clouds'),
    drift: gl.getUniformLocation(program, 'u_drift'),
    snow: gl.getUniformLocation(program, 'u_snow'),
    part: gl.getUniformLocation(program, 'u_part'),
    setHaze: createHazeSetter(gl, program),
  }
}
