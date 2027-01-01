import { PATTERNS, type Pattern } from '../../data/surfaces'
import { resetPixelStore } from '../webgl'

// Draws the textures of the ground in code. Each is a grey square that repeats; grey 0.5 leaves the
// colour of a surface as it is. Large light and dark spots would show the repeating; 'clouds' has those.

/** Side of the square in metres: a whole number of bricks, tiles and planks. */
export const PATTERN_METRES = 3.6
const SIZE = 512

/** Same numbers every time, from 0 to 1. */
function random(x: number, y: number, seed: number) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32
}

type Draw = (u: number, v: number) => number

/** Smooth noise around 0 with this many bumps across the square; u and v run from 0 to 1. */
function noise(bumpsX: number, bumpsY: number, seed: number): Draw {
  const bumps = Float32Array.from({ length: bumpsX * bumpsY }, (_, i) =>
    random(i % bumpsX, Math.floor(i / bumpsX), seed) - 0.5,
  )
  const ease = (t: number) => t * t * (3 - 2 * t)
  return (u, v) => {
    const left = Math.floor(u * bumpsX)
    const top = Math.floor(v * bumpsY)
    const right = (left + 1) % bumpsX
    const upperRow = top * bumpsX
    const lowerRow = ((top + 1) % bumpsY) * bumpsX
    const s = ease(u * bumpsX - left)
    const t = ease(v * bumpsY - top)
    const upper = bumps[upperRow + left] * (1 - s) + bumps[upperRow + right] * s
    const lower = bumps[lowerRow + left] * (1 - s) + bumps[lowerRow + right] * s
    return upper * (1 - t) + lower * t
  }
}

/** Adds up noises, each with its own strength, around a middle grey. */
const mixed = (...parts: [number, Draw][]): Draw => (u, v) => {
  let grey = 0.5
  for (const [strength, part] of parts) grey += strength * part(u, v)
  return grey
}

/** Rows of stones, each row shifted by half a stone, with dark joints. */
function stones(u: number, v: number, columns: number, rows: number, joint: number, seed: number) {
  const y = v * rows
  const row = Math.floor(y)
  const x = u * columns + (row % 2) / 2
  const column = Math.floor(x) % columns
  const toSide = Math.min(x % 1, 1 - (x % 1)) / columns
  const toRow = Math.min(y % 1, 1 - (y % 1)) / rows
  if (Math.min(toSide, toRow) * PATTERN_METRES < joint) return 0.2
  return 0.42 + 0.24 * random(column, row, seed)
}

const rough = noise(200, 200, 4)
const woodGrain = noise(12, 240, 14)

const draw: Record<Pattern, Draw> = {
  grain: mixed([0.5, noise(256, 256, 1)], [0.2, noise(90, 90, 2)]),
  bricks: (u, v) => stones(u, v, 18, 54, 0.005, 3) + 0.1 * rough(u, v),
  tiles: (u, v) => stones(u, v, 12, 12, 0.007, 5) + 0.1 * rough(u, v),
  blades: mixed([0.7, noise(220, 70, 7)], [0.3, noise(50, 50, 8)]),
  leaves: mixed([0.5, noise(22, 22, 9)], [0.7, noise(60, 60, 10)]),
  pebbles: mixed([0.8, noise(90, 90, 11)], [0.3, noise(30, 30, 12)]),
  planks: (u, v) => {
    const plank = v * 24
    if (plank % 1 < 0.1) return 0.15
    return 0.4 + 0.2 * random(Math.floor(plank), 0, 13) + 0.2 * woodGrain(u, v)
  },
  clouds: mixed([0.5, noise(4, 4, 15)], [0.3, noise(9, 9, 16)], [0.2, noise(21, 21, 17)]),
}

/** All textures, one after the other in the order of PATTERNS. Slow, so the worker does this. */
export function drawGroundPatterns() {
  const pixels = new Uint8Array(SIZE * SIZE * PATTERNS.length)
  let i = 0
  for (const pattern of PATTERNS) {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const grey = draw[pattern]((x + 0.5) / SIZE, (y + 0.5) / SIZE)
        pixels[i++] = Math.max(0, Math.min(255, grey * 255))
      }
    }
  }
  return pixels
}

/** One layer per pattern. */
export function uploadGroundPatterns(gl: WebGL2RenderingContext, pixels: Uint8Array) {
  const texture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture)
  resetPixelStore(gl)
  gl.texImage3D(
    gl.TEXTURE_2D_ARRAY, 0, gl.R8, SIZE, SIZE, PATTERNS.length, 0, gl.RED, gl.UNSIGNED_BYTE, pixels,
  )
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  // Keeps bricks sharp when seen at a low angle.
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic')
  if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4)
  return texture
}
