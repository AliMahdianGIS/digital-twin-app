import treeKinds from '../../data/treeKinds'
import { PICTURE_SIZE, PICTURES } from './treePictures'

const vertexSource = `#version 300 es
uniform highp sampler2D u_models; // one row per form, two pixels per corner
uniform mat4 u_matrix;
uniform vec2 u_units_per_metre;
uniform float u_grow;
uniform float u_appear;
// One value per kind of tree, two for the colours.
uniform vec3 u_leaf_colours[${2 * treeKinds.length}];
uniform float u_leafiness[${treeKinds.length}];
in vec2 a_position;
in float a_height;
in float a_style; // kind + 16 x form
out vec3 v_uv; // the third value is the picture
out vec3 v_colour;

// Each tree starts at its own moment and takes 40% of the animation to grow,
// shooting slightly past its full size before it settles.
float appearScale(float random) {
  float t = clamp((u_appear - random * 0.6) / 0.4, 0.0, 1.0) - 1.0;
  return 1.0 + t * t * (2.2 * t + 1.2);
}

void main() {
  int style = int(a_style);
  int kind = style & 15;
  int form = style >> 4;
  int pixel = gl_VertexID * 2;
  vec4 corner = texelFetch(u_models, ivec2(pixel, form), 0);
  float falls = corner.w; // -3 shadow, -2 trunk, -1 branch, from 0 leaves

  // Same random value for a tree every frame, taken from where it stands.
  float random = fract(sin(dot(a_position, vec2(0.129898, 0.78233))) * 43758.5453);
  float angle = random * 6.2831853;
  // Trees face any way, but all shadows fall the same way.
  mat2 turn = falls == -3.0 ? mat2(1.0) : mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  float height = a_height * 0.2 * u_grow * appearScale(fract(random * 29.0));
  float width = height * mix(0.85, 1.2, fract(random * 7.0));

  float leafiness = u_leafiness[kind];
  // Some trees are further into the season than others, except when all are full or bare.
  float variation = (fract(random * 91.0) - 0.5) * 1.6 * leafiness * (1.0 - leafiness);
  if (falls >= 0.0 && falls > leafiness + variation) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // fallen: all corners in one point outside the view
    return;
  }

  // Pull the branches in under the leaves, so they do not stick out of a full crown.
  float reach = falls == -1.0 ? 1.0 - 0.3 * leafiness : 1.0;
  vec2 ground = a_position + turn * corner.xy * reach * width * u_units_per_metre;
  gl_Position = u_matrix * vec4(ground, corner.z * height, 1.0);

  // Sun from the south-east; y points south in mercator.
  vec4 surface = texelFetch(u_models, ivec2(pixel + 1, form), 0);
  vec3 normal = vec3(turn * surface.xy, surface.z);
  float sunlight = 0.5 + 0.5 * dot(normal, normalize(vec3(0.5, 0.5, 0.7)));
  float light = 0.4 + 1.25 * sunlight * sunlight;
  vec3 leaves = mix(u_leaf_colours[kind * 2], u_leaf_colours[kind * 2 + 1], fract(random * 13.0));
  // Choose the shadow's value before the one assignment: overwriting v_colour in an if
  // makes the branches magenta on older Intel graphics (HD 4000 with Mesa).
  float brightness = falls == -3.0 ? mix(0.35, 1.0, leafiness) : light * fract(surface.w);
  v_colour = (falls < 0.0 ? vec3(1.0) : leaves * 2.15) * brightness;
  // The corners of a card come in the order 00, 10, 11, 01.
  int corner_of_card = gl_VertexID & 3;
  v_uv = vec3(corner_of_card == 1 || corner_of_card == 2, corner_of_card >= 2, floor(surface.w));
}`

const fragmentSource = `#version 300 es
precision mediump float;
uniform mediump sampler2DArray u_pictures;
uniform bool u_shadows;
uniform bool u_smooth_edges;
in highp vec3 v_uv;
in vec3 v_colour;
out vec4 fragColor;

void main() {
  vec4 picture = texture(u_pictures, v_uv);
  if (u_shadows) {
    fragColor = vec4(0.0, 0.0, 0.0, picture.a * v_colour.r * 0.38);
    return;
  }
  bool is_leaf = v_uv.z > ${PICTURES.indexOf('leaves')}.0 - 0.5;
  vec2 dx = dFdx(v_uv.xy);
  vec2 dy = dFdy(v_uv.xy);
  float stretch = max(dot(dx, dx), dot(dy, dy));
  // Thin twigs fade in the smaller mipmaps, so far trees need a lower limit.
  float mipmap = 0.5 * log2(max(stretch * ${PICTURE_SIZE * PICTURE_SIZE}.0, 1.0));
  float edge = mix(0.45, is_leaf ? 0.3 : 0.2, clamp(mipmap / 3.0, 0.0, 1.0));
  // Leaves seen from the side would be long streaks; let them fade out.
  if (is_leaf) picture *= smoothstep(0.08, 0.3, abs(dx.x * dy.y - dx.y * dy.x) / stretch);
  // With antialiasing, alpha is the share of the pixel that is covered.
  float cover = u_smooth_edges
    ? clamp((picture.a - edge) / max(fwidth(picture.a), 0.05) + 0.5, 0.0, 1.0)
    : step(edge, picture.a);
  if (cover < 0.05) discard;
  // The colours are premultiplied by alpha.
  fragColor = vec4(v_colour * picture.rgb / picture.a, cover);
}`

export function createTreeProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader) // freed together with the program
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const shaderLogs = gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s))
    throw new Error(`Tree shader failed: ${gl.getProgramInfoLog(program)} ${shaderLogs}`)
  }
  return program
}
