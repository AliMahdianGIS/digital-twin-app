import treeKinds from '../../data/treeKinds'

const vertexSource = `#version 300 es
uniform mat4 u_matrix;
uniform vec2 u_units_per_metre;
uniform float u_grow;
uniform float u_appear;
// One value per kind of tree, two for the colours.
uniform vec3 u_leaf_colours[${2 * treeKinds.length}];
uniform float u_leafiness[${treeKinds.length}];
uniform float u_pointed[${treeKinds.length}];
in vec3 a_vertex;
in vec2 a_uv;
in vec3 a_normal;
in float a_leaf;
in vec2 a_position;
in float a_height;
in float a_kind;
out vec2 v_uv;
out vec3 v_colour;
flat out int v_part; // 0 wood, 1 leaves, 2 bare twigs

// Each tree starts at its own moment and takes 40% of the animation to grow,
// shooting slightly past its full size before it settles.
float appearScale(float random) {
  float t = clamp((u_appear - random * 0.6) / 0.4, 0.0, 1.0) - 1.0;
  return 1.0 + t * t * (2.2 * t + 1.2);
}

// Reshapes the round crown into a cone that starts lower, with the trunk up to its top.
vec3 pointCrown(vec3 vertex, int part) {
  if (part == 0) return vertex * vec3(1.0, 1.0, 1.5);
  float z = clamp((vertex.z - 0.2) / 0.85, 0.0, 1.0);
  return vec3(vertex.xy * (0.12 + 1.35 * pow(1.0 - z, 1.4)), 0.12 + 0.95 * z);
}

void main() {
  // Same random value for a tree every frame, taken from where it stands.
  float random = fract(sin(dot(a_position, vec2(0.129898, 0.78233))) * 43758.5453);
  float angle = random * 6.2831853;
  mat2 turn = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  float height = a_height * 0.2 * u_grow * appearScale(fract(random * 29.0));
  float width = height * mix(0.85, 1.2, fract(random * 7.0));

  int kind = int(a_kind);
  float leafiness = u_leafiness[kind];
  // Some trees are further into the season than others, except when all are full or bare.
  float variation = (fract(random * 91.0) - 0.5) * 1.6 * leafiness * (1.0 - leafiness);
  v_part = a_leaf < -1.5 ? 0 : a_leaf < 0.0 ? 2 : 1;
  if (v_part == 1 && a_leaf > leafiness + variation) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // fallen: all corners in one point outside the view
    return;
  }

  // Pull the branches in under the leaves, so they do not stick out of a full crown.
  float reach = v_part == 2 ? 1.0 - 0.4 * leafiness : 1.0;
  vec3 vertex = u_pointed[kind] > 0.5 ? pointCrown(a_vertex, v_part) : a_vertex;
  vec2 ground = a_position + turn * vertex.xy * reach * width * u_units_per_metre;
  gl_Position = u_matrix * vec4(ground, vertex.z * height, 1.0);

  // Sun from the south-east; y points south in mercator.
  vec3 normal = vec3(turn * a_normal.xy, a_normal.z);
  float light = 0.8 + 0.36 * dot(normal, normalize(vec3(0.5, 0.5, 0.8)));
  vec3 leaves = mix(u_leaf_colours[kind * 2], u_leaf_colours[kind * 2 + 1], fract(random * 13.0));
  v_colour = (v_part == 1 ? leaves : vec3(0.35, 0.30, 0.25)) * light;
  v_uv = a_uv;
}`

const fragmentSource = `#version 300 es
precision mediump float;
uniform sampler2D u_leaves;
uniform sampler2D u_branches;
in vec2 v_uv;
in vec3 v_colour;
flat in int v_part;
out vec4 fragColor;

void main() {
  // Read both before any branch: mipmaps are undefined inside one.
  vec4 leaves = texture(u_leaves, v_uv);
  vec2 texels = fwidth(v_uv) * vec2(textureSize(u_branches, 0));
  float mipmap = log2(max(max(texels.x, texels.y), 1.0));
  float branch = texture(u_branches, v_uv).a;
  if (v_part == 1 && leaves.a < 0.4) discard;
  // Thin branches fade in the smaller mipmaps, so far trees need a lower limit.
  if (v_part == 2 && branch < mix(0.4, 0.05, clamp(mipmap / 3.0, 0.0, 1.0))) discard;
  // Smaller mipmaps mix in transparent black; dividing by alpha takes it out again.
  float shade = leaves.r / max(leaves.a, 0.01);
  fragColor = vec4(v_colour * (v_part == 1 ? shade : 1.0), 1.0);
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
