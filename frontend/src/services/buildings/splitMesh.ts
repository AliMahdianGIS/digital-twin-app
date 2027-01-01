import type { Box } from '../../entities/TreeData'
import { ROOF_EDGE } from './faceTable'

// Sorts the triangles of a tile by block of the city and by importance. So the renderer can skip
// blocks out of view, and leave out small parts far away: the number of triangles is what takes time.

const BLOCK_METRES = 250
const SMALL_FACE = 4 // square metres; smaller walls and roofs are about a pixel in the distance

/** Large walls and roofs, small ones (chimneys, dormers), raised edges of flat roofs. */
export const PARTS = 3

export interface Block {
  /** x0, y0, x1, y1 in position steps */
  box: Box
  /** Height of the highest corner, in the steps of the mesh */
  highest: number
  /** First index and number of indices for each of the PARTS */
  ranges: [number, number][]
}

/**
 * Each part has one stretch of the indices, with the blocks in the same order, so that blocks next
 * to each other can be drawn together.
 * @param words the vertices, see VERTEX_BYTES in readTile.ts
 * @param metres size of a position step for x and y, and of a height step
 */
export function splitMesh(words: Uint32Array, indices: Uint32Array, metres: [number, number, number]) {
  const wordsPerCorner = 4
  const x = (corner: number) => words[corner * wordsPerCorner] & 65535
  const y = (corner: number) => words[corner * wordsPerCorner] >>> 16
  const z = (corner: number) => words[corner * wordsPerCorner + 1] & 65535
  const faceOf = (corner: number) => words[corner * wordsPerCorner + 3]
  const triangles = indices.length / 3

  const areas = new Map<number, number>()
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2]
    const ux = (x(b) - x(a)) * metres[0], uy = (y(b) - y(a)) * metres[1], uz = (z(b) - z(a)) * metres[2]
    const vx = (x(c) - x(a)) * metres[0], vy = (y(c) - y(a)) * metres[1], vz = (z(c) - z(a)) * metres[2]
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
    areas.set(faceOf(a), (areas.get(faceOf(a)) ?? 0) + area)
  }

  const columns = Math.ceil((65536 * metres[0]) / BLOCK_METRES)
  const rows = Math.ceil((65536 * metres[1]) / BLOCK_METRES)
  const blocks = columns * rows
  const groupOf = new Uint32Array(triangles)
  const counts = new Uint32Array(blocks * PARTS)
  for (let t = 0; t < triangles; t++) {
    const corner = indices[t * 3]
    const face = faceOf(corner)
    // Face 0 is a collection of loose bits, mostly undersides.
    const part = face >= ROOF_EDGE ? 2 : face === 0 || areas.get(face)! < SMALL_FACE ? 1 : 0
    const column = Math.floor((x(corner) * metres[0]) / BLOCK_METRES)
    const row = Math.floor((y(corner) * metres[1]) / BLOCK_METRES)
    groupOf[t] = part * blocks + row * columns + column
    counts[groupOf[t]]++
  }
  const starts = new Uint32Array(counts.length)
  for (let group = 1; group < counts.length; group++) starts[group] = starts[group - 1] + counts[group - 1]

  const sorted = new Uint32Array(indices.length)
  const next = starts.slice()
  const found: Block[] = Array.from({ length: blocks }, (_, block) => ({
    box: [Infinity, Infinity, -Infinity, -Infinity],
    highest: 0,
    ranges: Array.from({ length: PARTS }, (_, part) => [
      starts[part * blocks + block] * 3,
      counts[part * blocks + block] * 3,
    ]),
  }))
  for (let t = 0; t < triangles; t++) {
    const at = next[groupOf[t]]++ * 3
    const block = found[groupOf[t] % blocks]
    for (let k = 0; k < 3; k++) {
      const corner = indices[t * 3 + k]
      sorted[at + k] = corner
      block.box[0] = Math.min(block.box[0], x(corner))
      block.box[1] = Math.min(block.box[1], y(corner))
      block.box[2] = Math.max(block.box[2], x(corner))
      block.box[3] = Math.max(block.box[3], y(corner))
      block.highest = Math.max(block.highest, z(corner))
    }
  }
  return { indices: sorted, blocks: found.filter(({ highest }) => highest > 0) }
}
