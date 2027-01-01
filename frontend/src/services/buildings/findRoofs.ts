import { type Corners, FACE_VALUES, randomOf, ROOF, toAngle, toSteps } from './faceTable'

// Puts the triangles of a tile together into whole roof faces and measures them, so that the shader
// can lay tiles in rows from gutter to ridge, and give each face one colour from the aerial photo.

/** Upward part of the normal from which something is a roof; anything steeper is a wall. */
export const ROOF_SLOPE = 0.3
/** Upward part of the normal from which a roof counts as flat. */
export const FLAT_SLOPE = 0.97
const SAME_DIRECTION = 0.996
const SAME_PLANE = 0.15 // metres
const EDGE_WIDTH = 0.3 // metres
const EDGE_HEIGHT = 0.06 // metres
const MIN_EDGED_SIZE = 3 // metres; smaller flat roofs are dormers and chimneys

interface Face {
  building: number
  normal: [number, number, number]
  /** A point in the plane */
  x: number
  y: number
  z: number
  lowest: number
  highest: number
  area: number
  /** Middle of the largest triangle, which certainly lies on the roof, unlike the middle of an L. */
  sampleX: number
  sampleY: number
  largest: number
  triangles: number[]
}

/** A corner of the raised edge of a flat roof; across is the distance from the outside, in metres. */
export interface EdgeCorner {
  x: number
  y: number
  height: number
  across: number
}

/**
 * @param firstNumber number in the table for the first roof
 * @param faceOfTriangle gets the number of the face of each roof triangle
 * @param directionOf direction of the main wall of a building, for the seams of flat roofs
 * @param stepsPerMetre position steps of the tile, for x and y
 */
export function findRoofs(
  corners: Corners,
  indices: Uint32Array,
  firstNumber: number,
  faceOfTriangle: Uint32Array,
  directionOf: (building: number) => number,
  stepsPerMetre: [number, number],
) {
  const faces = findFaces(corners, indices)
  const table = new Uint16Array(faces.length * FACE_VALUES)
  const edges: { face: number; quad: EdgeCorner[] }[] = []
  faces.forEach((face, i) => {
    const number = firstNumber + i
    for (const triangle of face.triangles) faceOfTriangle[triangle / 3] = number
    const [x, y, z] = face.normal
    const size = Math.sqrt(face.area)
    const isFlat = z > FLAT_SLOPE
    table.set(
      [
        Math.round(face.sampleX * stepsPerMetre[0]),
        Math.round(face.sampleY * stepsPerMetre[1]),
        toSteps(face.lowest),
        toSteps(face.highest),
        toSteps(size),
        ROOF,
        // Sloped roofs face the way the water runs.
        toAngle(isFlat ? directionOf(face.building) : Math.atan2(y, x)),
        randomOf(face.building),
      ],
      i * FACE_VALUES,
    )
    if (isFlat && size > MIN_EDGED_SIZE) {
      for (const quad of findEdges(face, corners, indices)) edges.push({ face: number, quad })
    }
  })
  return { table, edges }
}

function findFaces({ x, y, height, normals, building }: Corners, indices: Uint32Array) {
  const faces: Face[] = []
  const byBuilding = new Map<number, Face[]>()
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2]
    if (normals[a * 3 + 2] <= ROOF_SLOPE * 127) continue
    const length = Math.hypot(normals[a * 3], normals[a * 3 + 1], normals[a * 3 + 2])
    const nx = normals[a * 3] / length
    const ny = normals[a * 3 + 1] / length
    const nz = normals[a * 3 + 2] / length
    let own = byBuilding.get(building[a])
    if (!own) byBuilding.set(building[a], (own = []))
    // Backwards, because triangles of one face tend to follow each other.
    let face: Face | undefined
    for (let k = own.length - 1; k >= 0 && !face; k--) {
      const f = own[k]
      const [fx, fy, fz] = f.normal
      if (fx * nx + fy * ny + fz * nz < SAME_DIRECTION) continue
      const distance = (x[a] - f.x) * fx + (y[a] - f.y) * fy + (height[a] - f.z) * fz
      if (Math.abs(distance) < SAME_PLANE) face = f
    }
    if (!face) {
      face = {
        building: building[a], normal: [nx, ny, nz], x: x[a], y: y[a], z: height[a],
        lowest: Infinity, highest: 0, area: 0, sampleX: 0, sampleY: 0, largest: -1, triangles: [],
      }
      own.push(face)
      faces.push(face)
    }
    // Seen from above, divided by the slope for the real area.
    const area = Math.abs((x[b] - x[a]) * (y[c] - y[a]) - (y[b] - y[a]) * (x[c] - x[a])) / 2 / nz
    face.area += area
    if (area > face.largest) {
      face.largest = area
      face.sampleX = (x[a] + x[b] + x[c]) / 3
      face.sampleY = (y[a] + y[b] + y[c]) / 3
    }
    face.lowest = Math.min(face.lowest, height[a], height[b], height[c])
    face.highest = Math.max(face.highest, height[a], height[b], height[c])
    face.triangles.push(i)
  }
  return faces
}

/** Strips along the outline of a flat roof: the sides of triangles that no other triangle shares. */
function findEdges(face: Face, { x, y, height }: Corners, indices: Uint32Array) {
  const sides = new Map<string, [number, number, number] | null>()
  const name = (corner: number) => `${Math.round(x[corner] * 50)},${Math.round(y[corner] * 50)}`
  for (const triangle of face.triangles) {
    for (let k = 0; k < 3; k++) {
      const from = indices[triangle + k]
      const to = indices[triangle + ((k + 1) % 3)]
      const inside = indices[triangle + ((k + 2) % 3)]
      const names = [name(from), name(to)].sort()
      if (names[0] === names[1]) continue
      const key = names.join(' ')
      sides.set(key, sides.has(key) ? null : [from, to, inside])
    }
  }
  const quads: EdgeCorner[][] = []
  for (const side of sides.values()) {
    if (!side) continue
    const [from, to, inside] = side
    const dx = x[to] - x[from]
    const dy = y[to] - y[from]
    const length = Math.hypot(dx, dy)
    if (length < 0.4) continue
    const turn = dx * (y[inside] - y[from]) - dy * (x[inside] - x[from]) > 0 ? 1 : -1
    const inX = ((-dy * turn) / length) * EDGE_WIDTH
    const inY = ((dx * turn) / length) * EDGE_WIDTH
    const corner = (at: number, across: 0 | 1): EdgeCorner => ({
      x: x[at] + inX * across,
      y: y[at] + inY * across,
      height: height[at] + EDGE_HEIGHT,
      across: EDGE_WIDTH * across,
    })
    const quad = [corner(from, 0), corner(to, 0), corner(to, 1), corner(from, 1)]
    // The front of a triangle must be on top, as for the roofs themselves.
    quads.push(turn > 0 ? quad.reverse() : quad)
  }
  return quads
}
