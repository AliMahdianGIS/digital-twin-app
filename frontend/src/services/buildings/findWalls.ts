import { allWallStyles, wallStyleOf } from '../../data/wallStyles'
import { BLANK_WALL, type Corners, DOOR_WALL, FACE_VALUES, randomOf, toSteps } from './faceTable'
import { ROOF_SLOPE } from './findRoofs'

// Puts the triangles of a tile together into whole walls and measures them, so that the shader can
// divide each wall into windows. 3DBAG itself only knows loose triangles.

const SAME_DIRECTION = 0.995
const SAME_PLANE = 0.2 // metres
const END_ZONE = 0.35 // metres from the end of a wall in which its height is measured
const TOUCHING = 0.5 // metres between the walls of neighbours
const SAMPLE_STEP = 1 // metres

interface Plane {
  building: number
  x: number
  y: number
  normalX: number
  normalY: number
  triangles: { index: number; from: number; to: number }[]
}

interface Wall {
  /** Its number in the table */
  number: number
  plane: Plane
  /** Where it starts and ends along the plane, in metres */
  from: number
  to: number
  base: number
  peak: number
  /** Height at the start and at the end */
  eaves: [number, number]
  blank: boolean
  door: boolean
}

/** Metres along a plane; seen from outside, from left to right. */
const alongPlane = ({ x, y, normalX, normalY }: Plane, atX: number, atY: number) =>
  (atX - x) * normalY - (atY - y) * normalX

/**
 * @param indices three corners per triangle
 * @param yearOf year of construction of a building
 */
export function findWalls(corners: Corners, indices: ArrayLike<number>, yearOf: (building: number) => number) {
  const walls: Wall[] = []
  const faceOfTriangle = new Uint32Array(indices.length / 3)
  for (const plane of findPlanes(corners, indices)) splitPlane(plane, corners, indices, walls, faceOfTriangle)

  markSharedWalls(walls)
  const byBuilding = new Map<number, Wall[]>()
  for (const wall of walls) {
    const own = byBuilding.get(wall.plane.building)
    if (own) own.push(wall)
    else byBuilding.set(wall.plane.building, [wall])
  }
  const table = new Uint16Array((walls.length + 1) * FACE_VALUES)
  const directions = new Map<number, number>()
  for (const [building, own] of byBuilding) {
    const main = mainWall(own)
    if (main) directions.set(building, Math.atan2(main.plane.normalY, main.plane.normalX))
    const height = main ? Math.min(...main.eaves) : 0
    const style = wallStyleOf(yearOf(building), height)
    const typical = allWallStyles[style].storey
    const storeys = Math.max(1, Math.round(height / typical))
    const storey = Math.min(4.5, Math.max(2.4, height / storeys))
    addDoors(own, main)
    for (const wall of own) writeTable(table, wall, style, storey, building)
  }

  return {
    table,
    /** The number of the wall of each triangle, or 0 */
    faceOfTriangle,
    /** Which way the main wall of a building faces, in radians */
    directionOf: (building: number) => directions.get(building) ?? 0,
    /** How far a corner is from the start of a wall, in metres. */
    along(wall: number, corner: number) {
      const { plane, from } = walls[wall - 1]
      return Math.max(0, alongPlane(plane, corners.x[corner], corners.y[corner]) - from)
    },
  }
}

/** Triangles of one building that lie in the same upright plane. */
function findPlanes({ x, y, normals, building }: Corners, indices: ArrayLike<number>) {
  const planes: Plane[] = []
  const byBuilding = new Map<number, Plane[]>()
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]
    if (Math.abs(normals[a * 3 + 2]) > ROOF_SLOPE * 127) continue
    const length = Math.hypot(normals[a * 3], normals[a * 3 + 1])
    if (length === 0) continue
    const normalX = normals[a * 3] / length
    const normalY = normals[a * 3 + 1] / length
    let own = byBuilding.get(building[a])
    if (!own) byBuilding.set(building[a], (own = []))
    // Backwards, because triangles of one wall tend to follow each other.
    let plane: Plane | undefined
    for (let k = own.length - 1; k >= 0 && !plane; k--) {
      const p = own[k]
      if (p.normalX * normalX + p.normalY * normalY < SAME_DIRECTION) continue
      if (Math.abs((x[a] - p.x) * p.normalX + (y[a] - p.y) * p.normalY) < SAME_PLANE) plane = p
    }
    if (!plane) {
      plane = { building: building[a], x: x[a], y: y[a], normalX, normalY, triangles: [] }
      own.push(plane)
      planes.push(plane)
    }
    let from = Infinity, to = -Infinity
    for (let k = i; k < i + 3; k++) {
      const along = alongPlane(plane, x[indices[k]], y[indices[k]])
      from = Math.min(from, along)
      to = Math.max(to, along)
    }
    plane.triangles.push({ index: i, from, to })
  }
  return planes
}

/** A plane can hold several walls with open space between them, such as the two wings of a U. */
function splitPlane(
  plane: Plane,
  { x, y, height }: Corners,
  indices: ArrayLike<number>,
  walls: Wall[],
  faceOfTriangle: Uint32Array,
) {
  plane.triangles.sort((a, b) => a.from - b.from)
  const first = walls.length
  for (const { index, from, to } of plane.triangles) {
    let wall = walls.length > first ? walls[walls.length - 1] : undefined
    if (!wall || from > wall.to + 0.05) {
      wall = { number: walls.length + 1, plane, from, to, base: Infinity, peak: 0, eaves: [0, 0], blank: false, door: false }
      walls.push(wall)
    }
    wall.to = Math.max(wall.to, to)
    faceOfTriangle[index / 3] = walls.length
  }
  for (const { index } of plane.triangles) {
    const wall = walls[faceOfTriangle[index / 3] - 1]
    for (let k = index; k < index + 3; k++) {
      const corner = indices[k]
      const along = alongPlane(plane, x[corner], y[corner])
      const z = height[corner]
      wall.base = Math.min(wall.base, z)
      wall.peak = Math.max(wall.peak, z)
      if (along < wall.from + END_ZONE) wall.eaves[0] = Math.max(wall.eaves[0], z)
      if (along > wall.to - END_ZONE) wall.eaves[1] = Math.max(wall.eaves[1], z)
    }
  }
}

/** Walls against those of the neighbours have no windows, also where they rise above a lower house. */
function markSharedWalls(walls: Wall[]) {
  // Points along every wall, found back through a grid with squares of SAMPLE_STEP metres.
  const counts = walls.map((wall) =>
    // Sheds and edges do not hide a wall.
    wall.peak - wall.base < 2 ? 0 : Math.max(1, Math.round(width(wall) / SAMPLE_STEP)),
  )
  const total = counts.reduce((sum, count) => sum + count, 0)
  const sampleX = new Float32Array(total)
  const sampleY = new Float32Array(total)
  const wallOf = new Uint32Array(total)
  const next = new Int32Array(total) // the previous sample in the same square, or -1
  const heads = new Int32Array(2 ** Math.ceil(Math.log2(total * 2 + 2))).fill(-1)
  const square = (cellX: number, cellY: number) => {
    const hash = Math.imul(cellX, 73856093) ^ Math.imul(cellY, 19349663)
    return (hash ^ (hash >>> 15)) & (heads.length - 1)
  }
  let sample = 0
  walls.forEach(({ plane, from, to }, number) => {
    for (let i = 0; i < counts[number]; i++, sample++) {
      const along = from + ((i + 0.5) / counts[number]) * (to - from)
      sampleX[sample] = plane.x + along * plane.normalY
      sampleY[sample] = plane.y - along * plane.normalX
      wallOf[sample] = number
      const at = square(Math.floor(sampleX[sample] / SAMPLE_STEP), Math.floor(sampleY[sample] / SAMPLE_STEP))
      next[sample] = heads[at]
      heads[at] = sample
    }
  })

  const isCovered = (sample: number) => {
    const { building, normalX, normalY } = walls[wallOf[sample]].plane
    const cellX = Math.floor(sampleX[sample] / SAMPLE_STEP)
    const cellY = Math.floor(sampleY[sample] / SAMPLE_STEP)
    for (let y = cellY - 1; y <= cellY + 1; y++) {
      for (let x = cellX - 1; x <= cellX + 1; x++) {
        for (let other = heads[square(x, y)]; other >= 0; other = next[other]) {
          const dx = sampleX[other] - sampleX[sample]
          const dy = sampleY[other] - sampleY[sample]
          if (Math.abs(dx * normalX + dy * normalY) > TOUCHING) continue
          if (Math.abs(dx * normalY - dy * normalX) > SAMPLE_STEP) continue
          const facing = walls[wallOf[other]].plane
          const isOpposite = facing.normalX * normalX + facing.normalY * normalY < -0.9
          if (isOpposite && facing.building !== building) return true
        }
      }
    }
    return false
  }
  sample = 0
  walls.forEach((wall, number) => {
    let covered = 0
    for (let i = 0; i < counts[number]; i++) if (isCovered(sample++)) covered++
    wall.blank = covered > counts[number] / 2
  })
}

const width = (wall: Wall) => wall.to - wall.from

/** The widest wall on the ground that is not shared; otherwise the widest of all. */
function mainWall(walls: Wall[]) {
  const standing = walls.filter((wall) => wall.base < 1 && Math.min(...wall.eaves) > 2)
  const free = standing.filter((wall) => !wall.blank)
  const widest = (list: Wall[]) =>
    list.reduce<Wall | undefined>((best, wall) => (best && width(best) >= width(wall) ? best : wall), undefined)
  return widest(free) ?? widest(standing) ?? widest(walls)
}

/** Nothing tells which side is the street, so the back gets a door as well. */
function addDoors(walls: Wall[], main: Wall | undefined) {
  if (!main || main.blank || main.base > 1) return
  main.door = true
  const back = walls.filter(
    (wall) =>
      !wall.blank &&
      wall.base < 1 &&
      wall.plane.normalX * main.plane.normalX + wall.plane.normalY * main.plane.normalY < -0.9,
  )
  const widest = mainWall(back)
  if (widest && width(widest) > width(main) / 2) widest.door = true
}

function writeTable(table: Uint16Array, wall: Wall, style: number, storey: number, building: number) {
  table.set(
    [
      toSteps(width(wall)),
      toSteps(wall.eaves[0]),
      toSteps(wall.eaves[1]),
      toSteps(wall.base),
      toSteps(wall.peak),
      style + (wall.blank ? BLANK_WALL : 0) + (wall.door ? DOOR_WALL : 0),
      toSteps(storey),
      randomOf(building),
    ],
    wall.number * FACE_VALUES,
  )
}
