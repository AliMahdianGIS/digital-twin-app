import { type CustomLayerInterface, type Map, MercatorCoordinate } from 'maplibre-gl'
import { MERCATOR_PER_METRE, POSITION_MAX, toPositionSteps, viewRays } from '../camera'
import type { Lighting } from '../daylight'
import { createProgram } from '../webgl'

// Map layer that darkens the aerial photo below it, and draws the stars and the moon above the
// horizon. MapLibre draws the sky itself. By day this layer costs nothing.

const SHADE_SIZE = 0.02 // in web mercator 0..1: 800 km, well past the horizon

const vertexSource = `#version 300 es
uniform mat4 u_matrix; // takes position steps
uniform bool u_shade;
out vec2 v_screen;
void main() {
  int i = gl_VertexID;
  v_screen = vec2(i == 1 || i == 2 || i == 4 ? 1.0 : -1.0, i == 2 || i == 4 || i == 5 ? 1.0 : -1.0);
  // The shade lies flat on the ground, so that it ends at the horizon exactly where the map does.
  gl_Position = u_shade
    ? u_matrix * vec4((v_screen * 0.5 + 0.5) * ${POSITION_MAX}.0, 0.0, 1.0)
    : vec4(v_screen, 0.0, 1.0);
}`

const fragmentSource = `#version 300 es
precision highp float;
uniform mat3 u_rays;
uniform vec3 u_light;
uniform float u_stars;
uniform bool u_shade; // the ground, or else the stars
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

void main() {
  vec3 ray = normalize(u_rays * vec3(v_screen, 1.0)); // east, south, up
  float pixel = length(dFdx(ray)); // radians
  if (u_shade) {
    colour = vec4(u_light, 1.0); // multiplies what is there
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
  float above = step(0.0, ray.z);
  colour = vec4((vec3(0.9, 0.94, 1.0) * star * (1.0 - disc) + moon) * u_stars * above, 0.0);
}`

export function createSkyLayer(lighting: Lighting): CustomLayerInterface {
  let map: Map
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
      const { colour, stars } = lighting.light
      if (!parts || (stars === 0 && colour.every((value) => value === 1))) return
      gl.useProgram(parts.program)
      gl.uniformMatrix3fv(parts.rays, false, viewRays(defaultProjectionData.mainMatrix))
      const { x, y } = MercatorCoordinate.fromLngLat(map.getCenter())
      const area = new Float64Array([x - SHADE_SIZE / 2, y - SHADE_SIZE / 2, SHADE_SIZE, SHADE_SIZE])
      const matrix = toPositionSteps(defaultProjectionData.mainMatrix, area, MERCATOR_PER_METRE)
      gl.uniformMatrix4fv(parts.matrix, false, new Float32Array(matrix))
      gl.uniform3fv(parts.light, colour)
      gl.uniform1f(parts.stars, stars)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.STENCIL_TEST)
      gl.disable(gl.CULL_FACE)
      gl.enable(gl.BLEND)
      gl.blendEquation(gl.FUNC_ADD)
      gl.bindVertexArray(parts.vertexArray)
      gl.uniform1i(parts.shade, 1)
      gl.blendFunc(gl.DST_COLOR, gl.ZERO)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
      gl.uniform1i(parts.shade, 0)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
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
    shade: gl.getUniformLocation(program, 'u_shade'),
  }
}
