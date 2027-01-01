// Shared by the layers that draw with WebGL2 themselves.

export function createProgram(
  gl: WebGL2RenderingContext,
  name: string,
  vertexSource: string,
  fragmentSource: string,
  /** Fixed places for attributes; the others are up to the GPU. */
  attributes: Record<string, number> = {},
) {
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
  for (const [attribute, location] of Object.entries(attributes)) {
    gl.bindAttribLocation(program, location, attribute)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const shaderLogs = gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s))
    throw new Error(`${name} shader failed: ${gl.getProgramInfoLog(program)} ${shaderLogs}`)
  }
  return program
}

/** MapLibre leaves these set between its own uploads. */
export function resetPixelStore(gl: WebGL2RenderingContext) {
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
}
