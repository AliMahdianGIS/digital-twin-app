const vertexSource = `#version 300 es
uniform mat4 u_matrix;
uniform vec2 u_units_per_metre;
uniform float u_grow;
uniform float u_appear;
in vec3 a_vertex;
in vec2 a_uv;
in vec3 a_normal;
in float a_leaf;
in vec2 a_position;
in float a_height;
out vec2 v_uv;
out vec3 v_colour;
out float v_leaf;

// Each tree starts at its own moment and takes 40% of the animation to grow,
// shooting slightly past its full size before it settles.
float appearScale(float random) {
  float t = clamp((u_appear - random * 0.6) / 0.4, 0.0, 1.0) - 1.0;
  return 1.0 + t * t * (2.2 * t + 1.2);
}

void main() {
  // Same random value for a tree every frame, taken from where it stands.
  float random = fract(sin(dot(a_position, vec2(0.129898, 0.78233))) * 43758.5453);
  float angle = random * 6.2831853;
  mat2 turn = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  float height = a_height * 0.2 * u_grow * appearScale(fract(random * 29.0));
  float width = height * mix(0.85, 1.2, fract(random * 7.0));

  vec2 ground = a_position + turn * a_vertex.xy * width * u_units_per_metre;
  gl_Position = u_matrix * vec4(ground, a_vertex.z * height, 1.0);

  // Sun from the south-east; y points south in mercator.
  vec3 normal = vec3(turn * a_normal.xy, a_normal.z);
  float light = 0.8 + 0.36 * dot(normal, normalize(vec3(0.5, 0.5, 0.8)));
  vec3 leaves = mix(vec3(0.30, 0.39, 0.23), vec3(0.44, 0.50, 0.30), fract(random * 13.0));
  v_colour = mix(vec3(0.36, 0.29, 0.22), leaves, a_leaf) * light;
  v_uv = a_uv;
  v_leaf = a_leaf;
}`

const fragmentSource = `#version 300 es
precision mediump float;
uniform sampler2D u_leaves;
in vec2 v_uv;
in vec3 v_colour;
in float v_leaf;
out vec4 fragColor;

void main() {
  vec4 leaves = texture(u_leaves, v_uv);
  if (v_leaf > 0.5 && leaves.a < 0.4) discard;
  // Smaller mipmaps mix in transparent black; dividing by alpha takes it out again.
  float shade = leaves.r / max(leaves.a, 0.01);
  fragColor = vec4(v_colour * mix(1.0, shade, v_leaf), 1.0);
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
