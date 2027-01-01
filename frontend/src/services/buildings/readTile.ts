import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { mercatorPerMetreAt, POSITION_MAX } from '../camera'
import { type Corners, FACE_VALUES, ROOF_EDGE } from './faceTable'
import { findRoofs } from './findRoofs'
import { findWalls } from './findWalls'
import { type Block, splitMesh } from './splitMesh'

// Turns a 3DBAG tile (binary glTF, in metres from the centre of the earth) into a compact mesh on
// the flat map. Runs in a worker, because a tile in the centre has over a million corners.

/** One corner: x, y, height and metres along the wall (uint16), normal (3 x int8), 1 unused byte, face (uint32). */
export const VERTEX_BYTES = 16
/** Heights and distances along a wall are stored in these steps, in metres. */
export const HEIGHT_STEP = 0.01

export interface BuildingMesh {
  vertices: ArrayBuffer
  indices: Uint32Array<ArrayBuffer>
  blocks: Block[]
  /** Measurements of walls and roofs, see faceTable.ts */
  faces: Uint16Array<ArrayBuffer>
  /** west, north, width, height in web mercator 0..1; x and y run from 0 to POSITION_MAX across it */
  area: Float64Array
}

interface Accessor {
  bufferView: number
  byteOffset?: number
  componentType: number
  normalized?: boolean
  count: number
  type: 'SCALAR' | 'VEC3'
}

interface BufferView {
  buffer: number
  byteOffset?: number
  byteLength: number
  byteStride?: number
  extensions?: {
    EXT_meshopt_compression?: {
      byteOffset?: number
      byteLength: number
      byteStride: number
      count: number
      mode: string
      filter?: string
    }
  }
}

interface Gltf {
  accessors: Accessor[]
  bufferViews: BufferView[]
  nodes: { mesh?: number; matrix?: number[] }[]
  meshes: {
    primitives: {
      attributes: { POSITION: number; NORMAL: number; _FEATURE_ID_0: number }
      indices: number
    }[]
  }[]
  extensions?: {
    EXT_structural_metadata?: {
      propertyTables: { properties: Record<string, { values: number } | undefined> }[]
    }
  }
}

const COMPONENTS = {
  5120: { array: Int8Array, max: 127 },
  5121: { array: Uint8Array, max: 255 },
  5122: { array: Int16Array, max: 32767 },
  5123: { array: Uint16Array, max: 65535 },
  5125: { array: Uint32Array, max: 1 },
  5126: { array: Float32Array, max: 1 },
} as const

const GLTF_MAGIC = 0x46546c67
/** glTF has y pointing up; 3D Tiles has z pointing up. */
const Y_UP_TO_Z_UP = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1]
/** For the few buildings without a year; an ordinary one for Amsterdam. */
const UNKNOWN_YEAR = 1930
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

// The shape of the earth (WGS84)
const EQUATOR = 6378137
const POLE = 6356752.314245
const ECCENTRICITY = 1 - POLE ** 2 / EQUATOR ** 2
const SECOND_ECCENTRICITY = EQUATOR ** 2 / POLE ** 2 - 1

/** @param transform from the tile to metres from the centre of the earth, column by column */
export async function readTile(file: ArrayBuffer, transform: number[]): Promise<BuildingMesh> {
  await MeshoptDecoder.ready
  const { gltf, binary } = openGlb(file)
  const parts = gltf.nodes.flatMap(({ mesh, matrix }) => {
    if (mesh === undefined) return []
    const toEarth = multiply(transform, multiply(Y_UP_TO_Z_UP, matrix ?? IDENTITY))
    return gltf.meshes[mesh].primitives.map(({ attributes, indices }) => ({
      ...placeOnMap(readAccessor(gltf, binary, attributes.POSITION), toEarth),
      normals: turnNormals(readAccessor(gltf, binary, attributes.NORMAL), toEarth),
      buildings: readAccessor(gltf, binary, attributes._FEATURE_ID_0),
      indices: readAccessor(gltf, binary, indices),
    }))
  })

  const { corners, indices, area } = joinParts(parts)
  // Nobody sees the floors.
  const { normals, height } = corners
  const isFloor = (i: number) => normals[i * 3 + 2] < -64 && height[i] < 0.3
  const scaleX = POSITION_MAX / area.widthMetres
  const scaleY = POSITION_MAX / area.heightMetres
  const walls = findWalls(corners, indices, readYears(gltf, binary))
  const faceOfTriangle = walls.faceOfTriangle
  const firstRoof = walls.table.length / FACE_VALUES
  const roofs = findRoofs(corners, indices, firstRoof, faceOfTriangle, walls.directionOf, [scaleX, scaleY])

  const mesh = createMeshBuilder(indices.length + roofs.edges.length * 6)
  const addCorner = (x: number, y: number, height: number, along: number, normal: number, face: number) =>
    mesh.corner(
      clampStep(x * scaleX) | (clampStep(y * scaleY) << 16),
      clampStep(height / HEIGHT_STEP) | (clampStep(along / HEIGHT_STEP) << 16),
      normal,
      face,
    )
  for (let i = 0; i < indices.length; i += 3) {
    if (isFloor(indices[i]) && isFloor(indices[i + 1]) && isFloor(indices[i + 2])) continue
    const face = faceOfTriangle[i / 3]
    const add = (corner: number) => {
      const along = face > 0 && face < firstRoof ? walls.along(face, corner) : 0
      const n = corner * 3
      const normal = (normals[n] & 255) | ((normals[n + 1] & 255) << 8) | ((normals[n + 2] & 255) << 16)
      return addCorner(corners.x[corner], corners.y[corner], height[corner], along, normal, face)
    }
    mesh.triangle(add(indices[i]), add(indices[i + 1]), add(indices[i + 2]))
  }
  for (const { face, quad } of roofs.edges) {
    const [a, b, c, d] = quad.map(({ x, y, height, across }) =>
      addCorner(x, y, height, across, 127 << 16, (face | ROOF_EDGE) >>> 0),
    )
    mesh.triangle(a, b, c)
    mesh.triangle(a, c, d)
  }
  const faces = new Uint16Array(walls.table.length + roofs.table.length)
  faces.set(walls.table)
  faces.set(roofs.table, walls.table.length)
  const { words, indices: unsorted } = mesh.finish()
  const sorted = splitMesh(words, unsorted, [1 / scaleX, 1 / scaleY, HEIGHT_STEP])
  return { vertices: words.buffer, ...sorted, faces, area: area.mercator }
}

const clampStep = (value: number) => Math.min(65535, Math.max(0, Math.round(value)))

interface Part {
  x: Float64Array
  y: Float64Array
  height: Float32Array
  normals: Int8Array
  buildings: Values
  indices: Values
}

/** One list of corners in metres from the north-west, with every building on the ground. */
function joinParts(parts: Part[]) {
  let west = Infinity, north = Infinity, east = -Infinity, south = -Infinity
  // The map is flat, so each building stands on its own lowest point.
  const ground: number[] = []
  for (const { x, y, height, buildings } of parts) {
    for (let i = 0; i < height.length; i++) {
      west = Math.min(west, x[i])
      east = Math.max(east, x[i])
      north = Math.min(north, y[i])
      south = Math.max(south, y[i])
      const building = buildings.values[i * buildings.stride]
      ground[building] = Math.min(ground[building] ?? Infinity, height[i])
    }
  }
  const middle = Math.atan(Math.sinh(Math.PI * (1 - north - south))) * (180 / Math.PI)
  const metre = mercatorPerMetreAt(middle)

  const total = parts.reduce((sum, part) => sum + part.height.length, 0)
  const corners: Corners = {
    x: new Float32Array(total),
    y: new Float32Array(total),
    height: new Float32Array(total),
    normals: new Int8Array(total * 3),
    building: new Uint32Array(total),
  }
  const indices = new Uint32Array(parts.reduce((sum, part) => sum + part.indices.count, 0))
  let first = 0
  let used = 0
  for (const part of parts) {
    for (let i = 0; i < part.height.length; i++) {
      const building = part.buildings.values[i * part.buildings.stride]
      corners.x[first + i] = (part.x[i] - west) / metre
      corners.y[first + i] = (part.y[i] - north) / metre
      corners.height[first + i] = part.height[i] - ground[building]
      corners.building[first + i] = building
    }
    corners.normals.set(part.normals, first * 3)
    for (let i = 0; i < part.indices.count; i++) indices[used++] = part.indices.values[i] + first
    first += part.height.length
  }
  const area = {
    mercator: new Float64Array([west, north, east - west, south - north]),
    widthMetres: (east - west) / metre,
    heightMetres: (south - north) / metre,
  }
  return { corners, indices, area }
}

/** Year of construction per building, from the national register (BAG). */
function readYears(gltf: Gltf, binary: Uint8Array) {
  const table = gltf.extensions?.EXT_structural_metadata?.propertyTables[0]
  const view = table?.properties.oorspronkelijkbouwjaar?.values
  const years = view === undefined ? undefined : new Int32Array(readBufferView(gltf, binary, view).bytes.buffer)
  return (building: number) => {
    const year = years?.[building]
    return year && year < 3000 ? year : UNKNOWN_YEAR
  }
}

function openGlb(file: ArrayBuffer) {
  const header = new DataView(file)
  if (file.byteLength < 20 || header.getUint32(0, true) !== GLTF_MAGIC) {
    throw new Error('not a binary glTF file')
  }
  const jsonLength = header.getUint32(12, true)
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, jsonLength))) as Gltf
  return { gltf, binary: new Uint8Array(file, 28 + jsonLength) }
}

/** The bytes of a buffer view, unpacked and aligned. */
function readBufferView(gltf: Gltf, binary: Uint8Array, index: number) {
  const view = gltf.bufferViews[index]
  const packed = view.extensions?.EXT_meshopt_compression
  if (!packed) {
    const start = view.byteOffset ?? 0
    return { bytes: new Uint8Array(binary.slice(start, start + view.byteLength)), byteStride: view.byteStride }
  }
  const bytes = new Uint8Array(packed.count * packed.byteStride)
  const start = packed.byteOffset ?? 0
  MeshoptDecoder.decodeGltfBuffer(
    bytes, packed.count, packed.byteStride, binary.subarray(start, start + packed.byteLength),
    packed.mode, packed.filter,
  )
  return { bytes, byteStride: packed.byteStride }
}

/** The stride counts values, not bytes. */
function readAccessor(gltf: Gltf, binary: Uint8Array, index: number) {
  const { bufferView, byteOffset = 0, componentType, normalized, count, type } = gltf.accessors[index]
  const component = COMPONENTS[componentType as keyof typeof COMPONENTS]
  const size = component.array.BYTES_PER_ELEMENT
  const { bytes, byteStride } = readBufferView(gltf, binary, bufferView)
  return {
    values: new component.array(bytes.buffer, byteOffset),
    stride: (byteStride ?? size * (type === 'VEC3' ? 3 : 1)) / size,
    scale: normalized ? 1 / component.max : 1,
    count,
  }
}

type Values = ReturnType<typeof readAccessor>

/** Web mercator 0..1 and the height in metres for every corner. */
function placeOnMap({ values, stride, scale, count }: Values, m: number[]) {
  const x = new Float64Array(count)
  const y = new Float64Array(count)
  const height = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const a = values[i * stride] * scale
    const b = values[i * stride + 1] * scale
    const c = values[i * stride + 2] * scale
    const earthX = m[0] * a + m[4] * b + m[8] * c + m[12]
    const earthY = m[1] * a + m[5] * b + m[9] * c + m[13]
    const earthZ = m[2] * a + m[6] * b + m[10] * c + m[14]
    // Bowring's formula, accurate to far below a millimetre near the ground
    const fromAxis = Math.sqrt(earthX * earthX + earthY * earthY)
    const tanReduced = (earthZ * EQUATOR) / (fromAxis * POLE)
    const cosReduced = 1 / Math.sqrt(1 + tanReduced * tanReduced)
    const sinReduced = tanReduced * cosReduced
    const tanLatitude =
      (earthZ + SECOND_ECCENTRICITY * POLE * sinReduced ** 3) /
      (fromAxis - ECCENTRICITY * EQUATOR * cosReduced ** 3)
    const cosLatitude = 1 / Math.sqrt(1 + tanLatitude * tanLatitude)
    const sinLatitude = tanLatitude * cosLatitude
    x[i] = 0.5 + Math.atan2(earthY, earthX) / (2 * Math.PI)
    y[i] = 0.5 - Math.asinh(tanLatitude) / (2 * Math.PI)
    height[i] =
      fromAxis * cosLatitude + earthZ * sinLatitude -
      EQUATOR * Math.sqrt(1 - ECCENTRICITY * sinLatitude * sinLatitude)
  }
  return { x, y, height }
}

/** Normals as x to the east, y to the south (as in mercator) and z up, from -127 to 127. */
function turnNormals({ values, stride, count }: Values, m: number[]) {
  // Up at the centre of the tile is near enough for the whole tile.
  const longitude = Math.atan2(m[13], m[12])
  const latitude = Math.atan2(m[14], Math.hypot(m[12], m[13]) * (1 - ECCENTRICITY))
  const sinLon = Math.sin(longitude), cosLon = Math.cos(longitude)
  const sinLat = Math.sin(latitude), cosLat = Math.cos(latitude)
  const axes = [
    [-sinLon, cosLon, 0],
    [sinLat * cosLon, sinLat * sinLon, -cosLat],
    [cosLat * cosLon, cosLat * sinLon, sinLat],
  ].map((axis) =>
    [0, 4, 8].map((column) => axis[0] * m[column] + axis[1] * m[column + 1] + axis[2] * m[column + 2]),
  )
  const result = new Int8Array(count * 3)
  for (let i = 0; i < count; i++) {
    const a = values[i * stride], b = values[i * stride + 1], c = values[i * stride + 2]
    const x = axes[0][0] * a + axes[0][1] * b + axes[0][2] * c
    const y = axes[1][0] * a + axes[1][1] * b + axes[1][2] * c
    const z = axes[2][0] * a + axes[2][1] * b + axes[2][2] * c
    const scale = 127 / (Math.sqrt(x * x + y * y + z * z) || 1)
    result[i * 3] = Math.round(x * scale)
    result[i * 3 + 1] = Math.round(y * scale)
    result[i * 3 + 2] = Math.round(z * scale)
  }
  return result
}

/** Collects triangles and shares equal corners; 3DBAG gives almost every triangle its own three. */
function createMeshBuilder(maxCorners: number) {
  const words = new Uint32Array((maxCorners * VERTEX_BYTES) / 4)
  const indices = new Uint32Array(maxCorners)
  // Open addressing, at most half full; holds corner number + 1.
  const table = new Uint32Array(2 ** Math.ceil(Math.log2(maxCorners * 2 + 2)))
  const mask = table.length - 1
  let corners = 0
  let used = 0
  return {
    /** The words of one corner, as unsigned or signed 32-bit numbers. */
    corner(a: number, b: number, c: number, d: number) {
      let hash =
        Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791) ^ Math.imul(d, 1640531527)
      hash = Math.imul(hash ^ (hash >>> 15), 2246822507)
      let slot = (hash ^ (hash >>> 13)) & mask
      for (; table[slot]; slot = (slot + 1) & mask) {
        const at = (table[slot] - 1) * 4
        if (
          words[at] === a >>> 0 && words[at + 1] === b >>> 0 &&
          words[at + 2] === c >>> 0 && words[at + 3] === d
        ) {
          return table[slot] - 1
        }
      }
      words[corners * 4] = a
      words[corners * 4 + 1] = b
      words[corners * 4 + 2] = c
      words[corners * 4 + 3] = d
      table[slot] = ++corners
      return corners - 1
    },
    triangle(a: number, b: number, c: number) {
      if (a === b || b === c || a === c) return
      indices[used++] = a
      indices[used++] = b
      indices[used++] = c
    },
    finish: () => ({
      words: words.slice(0, corners * 4),
      indices: indices.slice(0, used),
    }),
  }
}

/** a x b for 4 x 4 matrices, column by column */
export function multiply(a: number[], b: number[]) {
  return b.map((_, i) => {
    const row = i % 4
    const column = i - row
    return a[row] * b[column] + a[4 + row] * b[column + 1] + a[8 + row] * b[column + 2] + a[12 + row] * b[column + 3]
  })
}
