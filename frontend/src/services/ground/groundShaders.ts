import surfaces, { PATTERNS, snowLeft, soaksUp, type SurfaceName } from '../../data/surfaces'
import { hazeSource, lightSource } from '../light/lightShader'
import { createProgram } from '../webgl'
import { PATTERN_METRES } from './groundPatterns'

export const ATTRIBUTES = { a_position: 0, a_paint: 1 }

const names = Object.keys(surfaces) as SurfaceName[]
export const SURFACE_COUNT = names.length

/** Pattern layer and contrast per surface; these never change. */
export const surfacePatterns = Object.values(surfaces).flatMap(({ pattern, contrast }) => [
  PATTERNS.indexOf(pattern),
  contrast,
])

const vertexSource = `#version 300 es
uniform mat4 u_matrix;
uniform float u_metres; // per step of a_position
uniform vec2 u_origin; // of the tile, in metres from a fixed place
uniform vec3 u_colours[${SURFACE_COUNT * 2}];
uniform vec2 u_patterns[${SURFACE_COUNT}];

in vec2 a_position;
in uvec4 a_paint; // surface, opacity, direction

out vec2 v_ground; // metres
out float v_opacity;
flat out vec3 v_colour;
flat out vec3 v_other_colour;
flat out vec2 v_pattern;
flat out vec2 v_direction;
flat out uint v_surface;

void main() {
  int surface = int(a_paint.x);
  v_surface = a_paint.x;
  v_opacity = float(a_paint.y) / 255.0;
  float angle = float(a_paint.z) * ${Math.PI / 256};
  v_direction = vec2(cos(angle), sin(angle));
  v_colour = u_colours[surface * 2];
  v_other_colour = u_colours[surface * 2 + 1];
  v_pattern = u_patterns[surface];
  v_ground = u_origin + a_position * u_metres;
  gl_Position = u_matrix * vec4(a_position, 0.0, 1.0);
}`

const fragmentSource = `#version 300 es
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray u_textures;
uniform vec3 u_eye; // metres from the same place as v_ground, and the height
uniform vec2 u_centre; // of the map, metres
uniform float u_radius; // metres; further away is the photo
uniform float u_opacity;
uniform float u_time; // seconds
uniform vec3 u_waves; // height, length, direction in radians; the first two are 1 for the sizes in WAVE

in vec2 v_ground;
in float v_opacity;
flat in vec3 v_colour;
flat in vec3 v_other_colour;
flat in vec2 v_pattern;
flat in vec2 v_direction;
flat in uint v_surface;

out vec4 colour;

const float CLOUDS = ${PATTERNS.indexOf('clouds')}.0;
const vec3 SKY = vec3(0.62, 0.71, 0.79);
const vec3 SUN = normalize(vec3(-0.45, -0.55, 0.7)); // y points south

${lightSource}
${hazeSource}

const float SNOW_LEFT[${SURFACE_COUNT}] = float[](${names.map((name) => (snowLeft[name] ?? 1).toFixed(2))});
const float GETS_WET[${SURFACE_COUNT}] = float[](${names.map((name) => (soaksUp.includes(name) ? '0.0' : '1.0'))});

float clouds(vec2 at) {
  return texture(u_textures, vec3(at, CLOUDS)).r;
}

// Metres between two crests, direction in radians from that of the wind, steepness. Different enough never to line up.
const int WAVES = 8;
const vec3 WAVE[WAVES] = vec3[](
  vec3(5.3, -0.05, 0.05), vec3(3.7, 0.65, 0.06), vec3(2.3, -0.4, 0.08), vec3(1.55, 0.45, 0.09),
  vec3(1.03, -0.85, 0.09), vec3(0.67, 1.1, 0.09), vec3(0.41, 0.0, 0.08), vec3(0.26, -1.3, 0.07)
);

/** Slope of the waves, which show once they are some pixels long. */
vec2 waves(float pixel) {
  // Bends the crests, or they would be straight lines.
  vec2 bend = vec2(clouds(v_ground / 53.0), clouds(v_ground.yx / 53.0 + 0.37)) - 0.5;
  vec2 slope = vec2(0.0);
  for (int i = 0; i < WAVES; i++) {
    float size = WAVE[i].x * u_waves.y;
    float fade = 1.0 - smoothstep(0.12, 0.35, pixel / size);
    if (fade == 0.0) break; // the next ones are smaller still
    float angle = WAVE[i].y + u_waves.z;
    vec2 direction = vec2(cos(angle), sin(angle));
    // Long waves travel faster. Whole waves per 1000 seconds, as u_time starts again after that.
    float beat = round(1000.0 * 0.9 / sqrt(size)) / 1000.0;
    float turns = dot(v_ground + bend * (0.8 + 2.5 * size), direction) / size - u_time * beat;
    float phase = fract(turns) * ${2 * Math.PI};
    slope += direction * cos(phase) * exp(sin(phase) - 0.6) * WAVE[i].z * fade; // pointed crests
  }
  // Gusts: rough water next to calm water.
  vec2 drift = round(14.0 * vec2(cos(u_waves.z), sin(u_waves.z))) / 1000.0;
  float gust = clouds(v_ground / 43.0 - drift * u_time);
  return slope * u_waves.x * mix(0.45, 1.3, smoothstep(0.35, 0.65, gust));
}

vec3 water(vec3 base, float pixel) {
  vec3 view = u_eye - vec3(v_ground, 0.0);
  float away = length(view);
  view /= away;
  // Two sheets of ripples that slide over each other, calmer in the distance.
  vec2 drift = vec2(u_time * 0.012, u_time * 0.007);
  vec2 a = v_ground / 17.0 + drift;
  vec2 b = v_ground.yx / 4.0 - drift * 2.0;
  const float STEP = 0.012;
  float here = clouds(a) + 0.5 * clouds(b);
  vec2 slope = vec2(
    clouds(a + vec2(STEP, 0.0)) + 0.5 * clouds(b + vec2(0.0, STEP)) - here,
    clouds(a + vec2(0.0, STEP)) + 0.5 * clouds(b + vec2(STEP, 0.0)) - here
  );
  vec2 wave = waves(pixel);
  vec3 normal = normalize(vec3(-slope * 0.9 / (1.0 + away / 400.0) - wave, 1.0));
  float mirror = 0.03 + 0.97 * pow(1.0 - max(dot(normal, view), 0.0), 5.0);
  float glint = pow(max(dot(reflect(-view, normal), SUN), 0.0), 90.0);
  // From above there is little reflection, so the sides of the waves also catch light.
  base *= 1.0 + clamp(dot(-wave, SUN.xy) * 2.8, -0.5, 1.1);
  vec3 sky = mix(vec3(0.68, 0.7, 0.72), SKY, u_sun);
  return mix(base, sky, min(mirror, 0.7)) + vec3(1.0, 0.94, 0.82) * glint * 0.1 * u_sun;
}

void main() {
  float pixel = max(length(dFdx(v_ground)), length(dFdy(v_ground))); // metres
  float visible = 1.0 - smoothstep(0.7, 1.0, distance(v_ground, u_centre) / u_radius);
  float patches = 0.6 * clouds(v_ground / 61.0) + 0.4 * clouds(v_ground.yx / 17.0);
  vec3 ground = mix(v_colour, v_other_colour, smoothstep(0.35, 0.65, patches));
  if (v_surface == ${names.indexOf('water')}u) {
    ground = water(ground, pixel);
  } else {
    vec2 turned = vec2(dot(v_ground, v_direction), dot(v_ground, vec2(-v_direction.y, v_direction.x)));
    float grey = texture(u_textures, vec3(turned / ${PATTERN_METRES}, v_pattern.x)).r;
    // Stones smaller than a pixel would only show how the pattern repeats.
    float contrast = v_pattern.y * 1.6 * (1.0 - smoothstep(0.06, 0.3, pixel));
    ground *= 1.0 + (grey - 0.5) * contrast;
  }
  // Where little snow is left, it lies in patches.
  float left = SNOW_LEFT[v_surface];
  ground = mix(ground, SNOW * (0.94 + 0.12 * patches), u_snow * 0.92 * left * mix(smoothstep(0.35, 0.6, patches), 1.0, left));
  float wet = u_wet * GETS_WET[v_surface];
  ground *= (1.0 - 0.3 * wet) * lightAt(v_ground, 0.0);
  if (wet > 0.0) {
    vec3 view = normalize(u_eye - vec3(v_ground, 0.0));
    float puddle = smoothstep(0.52, 0.6, 0.5 * clouds(v_ground / 23.0) + 0.5 * clouds(v_ground.yx / 7.0));
    float mirror = 0.04 + 0.9 * pow(1.0 - view.z, 3.0);
    ground = mix(ground, u_haze.rgb, wet * mirror * mix(0.35, 1.0, puddle));
  }
  ground = inHaze(ground);
  float alpha = visible * v_opacity * u_opacity;
  // Rails and kerbs thinner than a pixel would break up into dots.
  if (v_surface == ${names.indexOf('rail')}u) alpha *= 1.0 - smoothstep(0.06, 0.2, pixel);
  if (v_surface == ${names.indexOf('stone')}u) alpha *= 1.0 - smoothstep(0.25, 0.8, pixel);
  if (v_surface == ${names.indexOf('shade')}u) alpha *= 1.0 - smoothstep(0.5, 1.1, pixel);
  colour = vec4(ground * alpha, alpha);
}`

export const createGroundProgram = (gl: WebGL2RenderingContext) =>
  createProgram(gl, 'Ground', vertexSource, fragmentSource, ATTRIBUTES)
