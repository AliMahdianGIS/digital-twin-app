import type { Box } from '../../entities/TreeData'
import { boxDepth, CITY, MERCATOR_PER_METRE, POSITION_MAX, toPositionSteps } from '../camera'
import type { MapLight } from '../daylight'
import { createProgram } from '../webgl'
import { buildLampModels, BULB_HEIGHT, FLOATS_PER_CORNER } from './lampModel'
import { createHazeSetter, createLightSetter, hazeSource, lightSource } from './lightShader'
import { LAMP_MAP_METRES, lampStrength, type StreetLamps } from './streetLamps'

const MAP_PIXELS = 1024
const MAP_STEP = 64 // metres; the lamp map moves along with the map centre in steps of this
const REACH = 17 // metres around a lamp post that get light
const TALLEST_LAMP = 6 // metres
// On screen, in CSS pixels per metre:
const POSTS_ABOVE = 1.2 // smaller posts are left out; they are full size from twice this
const NEAR_ABOVE = 9 // the detailed model
const ATTRIBUTES = { a_lamp: 0, a_corner: 1, a_normal: 2, a_face: 3 }

/** The corners of a square of two triangles, from -1 to 1. */
const squareSource = `
in vec2 a_lamp; // metres from CITY
vec2 corner(int i) {
  return vec2(i == 1 || i == 2 || i == 4 ? 1.0 : -1.0, i == 2 || i == 4 || i == 5 ? 1.0 : -1.0);
}`

const mapVertexSource = `#version 300 es
uniform vec2 u_corner; // of the lamp map, metres from CITY
out vec2 v_at;
${squareSource}
void main() {
  v_at = corner(gl_VertexID);
  gl_Position = vec4((a_lamp + v_at * ${REACH}.0 - u_corner) / ${LAMP_MAP_METRES / 2}.0 - 1.0, 0.0, 1.0);
}`

const mapFragmentSource = `#version 300 es
precision highp float;
in vec2 v_at;
out vec4 colour;
void main() {
  float light = max(0.0, 1.0 - dot(v_at, v_at));
  colour = vec4(light * light * 0.8);
}`

const postVertexSource = `#version 300 es
uniform mat4 u_matrix; // takes metres
uniform float u_scale; // pixels per metre at depth 1
uniform float u_grow;
uniform float u_ratio; // pixels per CSS pixel
in vec2 a_lamp;
in vec3 a_corner;
in vec3 a_normal;
in vec2 a_face; // place across the face, 1 for glass
out vec3 v_colour; // of the iron
out vec3 v_glass;
out float v_across;
flat out float v_is_glass;
${lightSource}
void main() {
  float metre = u_scale / max((u_matrix * vec4(a_lamp, 0.0, 1.0)).w, 0.001); // in pixels
  // Grows in when it is large enough to see, and is never so thin that it breaks up into dots.
  float size = u_grow * smoothstep(${POSTS_ABOVE}, ${POSTS_ABOVE * 2}, metre / u_ratio);
  float radius = length(a_corner.xy);
  float wider = radius > 0.0 ? max(1.0, 0.45 / (radius * metre)) : 1.0;
  float angle = fract(sin(dot(a_lamp, vec2(0.129898, 0.78233))) * 43758.5453) * 6.2831853;
  mat2 turn = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  float height = a_corner.z * size;
  gl_Position = u_matrix * vec4(a_lamp + turn * a_corner.xy * wider * size, height, 1.0);

  vec3 normal = vec3(turn * a_normal.xy, a_normal.z);
  float sunlight = sunlightOn(normal);
  v_colour = vec3(0.12, 0.2, 0.165) * (0.45 + 1.1 * sunlight) * lightAt(a_lamp, height);
  v_glass = vec3(0.74, 0.79, 0.78) * (0.55 + 0.6 * sunlight) * u_light;
  v_across = a_face.x;
  v_is_glass = a_face.y;
}`

const postFragmentSource = `#version 300 es
precision highp float;
uniform float u_strength;
in vec3 v_colour;
in vec3 v_glass;
in float v_across;
flat in float v_is_glass;
out vec4 colour;
${hazeSource}
void main() {
  // Iron bars between the panes
  float across = abs(v_across);
  float pane = v_is_glass * (1.0 - smoothstep(0.84, 0.84 + max(fwidth(v_across), 0.02), across));
  vec3 lit = mix(vec3(1.0, 0.9, 0.68), vec3(1.0, 0.7, 0.36), across);
  colour = vec4(inHaze(mix(v_colour, mix(v_glass, lit, u_strength), pane)), 1.0);
}`

const glowVertexSource = `#version 300 es
uniform mat4 u_matrix; // takes metres
uniform vec2 u_screen; // pixels
uniform float u_scale; // pixels per metre at depth 1
uniform float u_ratio; // pixels per CSS pixel
uniform vec3 u_closer; // what depth is made of, see draw
out vec2 v_at;
${squareSource}
void main() {
  v_at = corner(gl_VertexID);
  gl_Position = u_matrix * vec4(a_lamp, ${BULB_HEIGHT}, 1.0);
  float w = gl_Position.w;
  float metre = u_scale / max(w, 0.001); // in pixels
  // In front of its own lantern, but still behind walls and trees.
  float closer = max(w - u_closer.z, w * 0.5);
  gl_Position.z = (u_closer.x + u_closer.y / closer) * w;
  // Stays visible from far away
  gl_Position.xy += v_at * max(metre * 1.5, 1.7 * u_ratio) * 2.0 / u_screen * w;
}`

const glowFragmentSource = `#version 300 es
precision highp float;
uniform float u_strength;
in vec2 v_at;
out vec4 colour;
${hazeSource}
void main() {
  float away = length(v_at);
  float halo = pow(max(0.0, 1.0 - away), 2.0);
  float bulb = smoothstep(0.2, 0.04, away);
  // Alpha 0 adds the light to what is behind.
  colour = vec4((vec3(1.0, 0.62, 0.28) * halo * 0.7 + vec3(1.0, 0.88, 0.68) * bulb * 0.8) * u_strength * (1.0 - hazeHere()), 0.0);
}`

/** The lamps of one ground tile in the buffer. */
interface Run {
  first: number
  count: number
  box: Box
}

export type LampRenderer = ReturnType<typeof createLampRenderer>

/** Everything tied to the GL context; call dispose to free it. */
export function createLampRenderer(gl: WebGL2RenderingContext, lamps: StreetLamps) {
  const mapProgram = createProgram(gl, 'Lamp map', mapVertexSource, mapFragmentSource, ATTRIBUTES)
  const postProgram = createProgram(gl, 'Lamp post', postVertexSource, postFragmentSource, ATTRIBUTES)
  const glowProgram = createProgram(gl, 'Lamp glow', glowVertexSource, glowFragmentSource, ATTRIBUTES)
  const setLight = createLightSetter(gl, postProgram)
  const setGlowHaze = createHazeSetter(gl, glowProgram)
  const corner = gl.getUniformLocation(mapProgram, 'u_corner')
  const post = {
    matrix: gl.getUniformLocation(postProgram, 'u_matrix'),
    scale: gl.getUniformLocation(postProgram, 'u_scale'),
    ratio: gl.getUniformLocation(postProgram, 'u_ratio'),
    grow: gl.getUniformLocation(postProgram, 'u_grow'),
    strength: gl.getUniformLocation(postProgram, 'u_strength'),
  }
  const glow = {
    matrix: gl.getUniformLocation(glowProgram, 'u_matrix'),
    screen: gl.getUniformLocation(glowProgram, 'u_screen'),
    scale: gl.getUniformLocation(glowProgram, 'u_scale'),
    ratio: gl.getUniformLocation(glowProgram, 'u_ratio'),
    closer: gl.getUniformLocation(glowProgram, 'u_closer'),
    strength: gl.getUniformLocation(glowProgram, 'u_strength'),
  }

  const vertexArray = gl.createVertexArray()
  const buffer = gl.createBuffer()
  gl.bindVertexArray(vertexArray)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.enableVertexAttribArray(ATTRIBUTES.a_lamp)
  gl.vertexAttribPointer(ATTRIBUTES.a_lamp, 2, gl.FLOAT, false, 0, 0)
  gl.vertexAttribDivisor(ATTRIBUTES.a_lamp, 1)

  // The posts have their own corners next to the same places.
  const postArray = gl.createVertexArray()
  const model = gl.createBuffer()
  const { corners, nearCount, farCount } = buildLampModels()
  gl.bindVertexArray(postArray)
  gl.bindBuffer(gl.ARRAY_BUFFER, model)
  gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW)
  for (const [location, size, start] of [
    [ATTRIBUTES.a_corner, 3, 0], [ATTRIBUTES.a_normal, 3, 3], [ATTRIBUTES.a_face, 2, 6],
  ]) {
    gl.enableVertexAttribArray(location)
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, FLOATS_PER_CORNER * 4, start * 4)
  }
  gl.enableVertexAttribArray(ATTRIBUTES.a_lamp) // draw points it at a tile
  gl.vertexAttribDivisor(ATTRIBUTES.a_lamp, 1)
  gl.bindVertexArray(null)

  const texture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, MAP_PIXELS, MAP_PIXELS)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const framebuffer = gl.createFramebuffer()
  lamps.map = texture

  let count = 0
  let runs: Run[] = []
  let uploaded = -1 // version of the lamps in the buffer
  let drawn = '' // what the lamp map shows

  function upload() {
    const all = [...lamps.tiles.values()]
    const positions = new Float32Array(all.reduce((sum, { length }) => sum + length, 0))
    let at = 0
    runs = []
    for (const tile of all) {
      positions.set(tile, at)
      runs.push({ first: at / 2, count: tile.length / 2, box: boxAround(tile) })
      at += tile.length
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW)
    count = positions.length / 2
    uploaded = lamps.version
  }

  return {
    /** Takes over lamps that were loaded since the last time. */
    update() {
      if (uploaded !== lamps.version) upload()
    },

    /** Draws the lamp map again if lamps were loaded or the map has moved on. Call it from prerender, after update. */
    updateMap(centre: { x: number; y: number }) {
      const cornerOf = (middle: number, city: number) =>
        Math.round((middle - city) / MERCATOR_PER_METRE / MAP_STEP) * MAP_STEP - LAMP_MAP_METRES / 2
      const x = cornerOf(centre.x, CITY.x)
      const y = cornerOf(centre.y, CITY.y)
      const wanted = `${lamps.version}/${x}/${y}`
      if (wanted === drawn) return
      drawn = wanted
      lamps.west = CITY.x + x * MERCATOR_PER_METRE
      lamps.north = CITY.y + y * MERCATOR_PER_METRE

      const viewport = gl.getParameter(gl.VIEWPORT) as Int32Array
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
      gl.viewport(0, 0, MAP_PIXELS, MAP_PIXELS)
      gl.colorMask(true, true, true, true)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.STENCIL_TEST)
      gl.disable(gl.CULL_FACE)
      gl.enable(gl.BLEND)
      gl.blendEquation(gl.FUNC_ADD)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.useProgram(mapProgram)
      gl.uniform2f(corner, x, y)
      gl.bindVertexArray(vertexArray)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count)
      gl.bindVertexArray(null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(viewport[0], viewport[1], viewport[2], viewport[3])
    },

    draw(mapMatrix: ArrayLike<number>, light: MapLight) {
      // Position steps of one metre
      const size = POSITION_MAX * MERCATOR_PER_METRE
      const exact = toPositionSteps(mapMatrix, new Float64Array([CITY.x, CITY.y, size, size]), MERCATOR_PER_METRE)
      const matrix = new Float32Array(exact)
      const scale = (Math.hypot(exact[0], exact[4]) * gl.drawingBufferWidth) / 2
      const strength = lampStrength(light, lamps)

      gl.useProgram(postProgram)
      setLight(light, lamps, { ...CITY, width: MERCATOR_PER_METRE, height: MERCATOR_PER_METRE })
      gl.uniformMatrix4fv(post.matrix, false, matrix)
      gl.uniform1f(post.scale, scale)
      gl.uniform1f(post.ratio, devicePixelRatio)
      gl.uniform1f(post.grow, lamps.opacity)
      gl.uniform1f(post.strength, strength)
      gl.disable(gl.CULL_FACE)
      gl.disable(gl.BLEND)
      gl.depthMask(true)
      gl.bindVertexArray(postArray)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      for (const { first, count, box } of runs) {
        const depth = boxDepth(exact, box, TALLEST_LAMP)
        if (depth === null) continue
        const pixelsPerMetre = depth > 0 ? scale / depth / devicePixelRatio : Infinity
        if (pixelsPerMetre < POSTS_ABOVE) continue
        // WebGL2 has no "first instance", so point the attribute at the lamps of this tile.
        gl.vertexAttribPointer(ATTRIBUTES.a_lamp, 2, gl.FLOAT, false, 0, first * 2 * Float32Array.BYTES_PER_ELEMENT)
        const isNear = pixelsPerMetre > NEAR_ABOVE
        gl.drawArraysInstanced(gl.TRIANGLES, isNear ? 0 : nearCount, isNear ? nearCount : farCount, count)
      }

      if (strength > 0) {
        gl.useProgram(glowProgram)
        setGlowHaze(light)
        gl.uniformMatrix4fv(glow.matrix, false, matrix)
        gl.uniform2f(glow.screen, gl.drawingBufferWidth, gl.drawingBufferHeight)
        gl.uniform1f(glow.scale, scale)
        gl.uniform1f(glow.ratio, devicePixelRatio)
        gl.uniform1f(glow.strength, strength)
        // Depth on screen is a + b / w, with w the distance. The last value is 0.7 m of distance.
        const a = exact[10] / exact[11]
        gl.uniform3f(glow.closer, a, exact[14] - a * exact[15], 0.7 * Math.hypot(exact[3], exact[7], exact[11]))
        gl.enable(gl.BLEND)
        gl.blendEquation(gl.FUNC_ADD)
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
        gl.depthMask(false)
        gl.bindVertexArray(vertexArray)
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count)
      }
      gl.bindVertexArray(null)
    },

    dispose() {
      lamps.map = null
      gl.deleteProgram(mapProgram)
      gl.deleteProgram(postProgram)
      gl.deleteProgram(glowProgram)
      gl.deleteVertexArray(vertexArray)
      gl.deleteVertexArray(postArray)
      gl.deleteBuffer(buffer)
      gl.deleteBuffer(model)
      gl.deleteTexture(texture)
      gl.deleteFramebuffer(framebuffer)
    },
  }
}

function boxAround(places: Float32Array): Box {
  const xs = places.filter((_, i) => i % 2 === 0)
  const ys = places.filter((_, i) => i % 2 === 1)
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
