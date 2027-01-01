import { allWallStyles, wallStyleOf } from '../../data/wallStyles'
import { BLANK_WALL, type Corners, DOOR_WALL, FACE_VALUES, randomOf, STEPPED_WALL, toSteps } from './faceTable'
import { ROOF_SLOPE } from './findRoofs'

// Puts the triangles of a tile together into whole walls and measures them, so that the shader can
// divide each wall into windows. 3DBAG itself only knows loose triangles.

const SAME_DIRECTION = 0.995
const SAME_PLANE = 0.2 // metres
const LONG = 6 // metres; triangles from this length tell well which way a wall faces
const END_ZONE = 0.35 // metres from the end of a wall in which its height is measured
const TOUCHING = 0.5 // metres between the walls of neighbours
const SAMPLE_STEP = 1 // metres
const TOP_STEP = 0.5 // metres along a wall between the places where its top is measured
const STEEPEST_GABLE = 3 // metres up per metre along; where the top rises faster, it has a step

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
  /** Height of the top at even distances along the wall; 0 where there is no wall */
  tops: Float32Array
  /** The top is not a straight line or a gable, so the eaves do not describe it. */
  stepped: boolean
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
  const columnTops: number[] = [] // of stepped walls; they follow the walls in the table
  const directions = new Map<number, number>()
  for (const [building, own] of byBuilding) {
    const main = mainWall(own)
    if (main) directions.set(building, Math.atan2(main.plane.normalY, main.plane.normalX))
    const height = main ? usualHeight(main) : 0
    const style = wallStyleOf(yearOf(building), height)
    const typical = allWallStyles[style].storey
    const storeys = Math.max(1, Math.round(height / typical))
    const storey = Math.min(4.5, Math.max(2.4, height / storeys))
    addDoors(own, main)
    for (const wall of own) {
      const firstTop = table.length + columnTops.length
      if (wall.stepped && !wall.blank) columnTops.push(...topsPerColumn(wall, style))
      writeTable(table, wall, style, storey, building, firstTop)
    }
  }

  // Whole faces, because the roofs come next.
  const all = new Uint16Array(table.length + Math.ceil(columnTops.length / FACE_VALUES) * FACE_VALUES)
  all.set(table)
  all.set(columnTops, table.length)

  return {
    /** Measurements of the walls, then the heights per window column of stepped walls */
    table: all,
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
function findPlanes(corners: Corners, indices: ArrayLike<number>) {
  const { x, y, normals, building } = corners
  const planes: Plane[] = []
  const byBuilding = new Map<number, Plane[]>()
  const long: { index: number; length: number }[] = []
  const short: number[] = []
  for (let i = 0; i < indices.length; i += 3) {
    const n = indices[i] * 3
    if (Math.abs(normals[n + 2]) > ROOF_SLOPE * 127 || (normals[n] === 0 && normals[n + 1] === 0)) continue
    const length = levelLength(corners, indices, i)
    if (length > LONG) long.push({ index: i, length })
    else short.push(i)
  }
  // The longest first, so that they decide which way a plane faces.
  long.sort((a, b) => b.length - a.length)
  for (const i of [...long.map(({ index }) => index), ...short]) {
    const a = indices[i]
    const [normalX, normalY] = facingOf(corners, indices, i)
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

/** The longest side of a triangle as seen from above, in metres. */
function levelLength({ x, y }: Corners, indices: ArrayLike<number>, first: number) {
  const [a, b, c] = [indices[first], indices[first + 1], indices[first + 2]]
  return Math.max(
    Math.hypot(x[b] - x[a], y[b] - y[a]),
    Math.hypot(x[c] - x[b], y[c] - y[b]),
    Math.hypot(x[a] - x[c], y[a] - y[c]),
  )
}

/**
 * Which way an upright triangle faces, seen from above. The normals of the tile are rounded to half
 * a degree, almost a metre at the end of a long wall, so the corners tell it better.
 */
function facingOf({ x, y, height, normals }: Corners, indices: ArrayLike<number>, first: number) {
  const [a, b, c] = [indices[first], indices[first + 1], indices[first + 2]]
  const roundedX = normals[a * 3], roundedY = normals[a * 3 + 1]
  const rounded = Math.hypot(roundedX, roundedY)
  const ux = x[b] - x[a], uy = y[b] - y[a], uz = height[b] - height[a]
  const vx = x[c] - x[a], vy = y[c] - y[a], vz = height[c] - height[a]
  const crossX = uy * vz - uz * vy
  const crossY = uz * vx - ux * vz
  const length = Math.hypot(crossX, crossY)
  const agreement = (crossX * roundedX + crossY * roundedY) / (length * rounded)
  // Slivers have no clear direction of their own.
  if (!(Math.abs(agreement) > SAME_DIRECTION)) return [roundedX / rounded, roundedY / rounded]
  const scale = Math.sign(agreement) / length
  return [crossX * scale, crossY * scale]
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
      wall = { number: walls.length + 1, plane, from, to, base: Infinity, peak: 0, eaves: [0, 0], tops: NO_TOPS, stepped: false, blank: false, door: false }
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
  for (let i = first; i < walls.length; i++) {
    walls[i].tops = new Float32Array(Math.max(1, Math.round(width(walls[i]) / TOP_STEP)))
  }
  for (const { index } of plane.triangles) {
    const wall = walls[faceOfTriangle[index / 3] - 1]
    const step = width(wall) / wall.tops.length
    for (let k = 0; k < 3; k++) {
      const a = indices[index + k]
      const b = indices[index + ((k + 1) % 3)]
      const alongA = alongPlane(plane, x[a], y[a]) - wall.from
      const alongB = alongPlane(plane, x[b], y[b]) - wall.from
      if (alongA === alongB) continue
      // The places that lie between the two ends of this side
      const start = Math.max(0, Math.ceil(Math.min(alongA, alongB) / step - 0.5))
      const end = Math.min(wall.tops.length - 1, Math.floor(Math.max(alongA, alongB) / step - 0.5))
      for (let i = start; i <= end; i++) {
        const share = ((i + 0.5) * step - alongA) / (alongB - alongA)
        wall.tops[i] = Math.max(wall.tops[i], height[a] + (height[b] - height[a]) * share)
      }
    }
  }
  for (let i = first; i < walls.length; i++) walls[i].stepped = isStepped(walls[i])
}

function isStepped(wall: Wall) {
  const { eaves: [left, right], tops } = wall
  const step = width(wall) / tops.length
  const isGable = Math.abs(left - right) < 1 && tops.every((top) => top > Math.min(left, right) - 0.5)
  let previous = left
  for (let i = 0; i <= tops.length; i++) {
    const top = i < tops.length ? tops[i] : right
    if (Math.abs(top - previous) > STEEPEST_GABLE * step + 0.5) return true
    const straight = left + ((right - left) * (i + 0.5)) / tops.length
    if (!isGable && i < tops.length && Math.abs(top - straight) > 0.5) return true
    previous = top
  }
  return false
}

/** Up to where windows fit in each column, in steps. The shader divides a wall into the same columns. */
function topsPerColumn(wall: Wall, style: number) {
  const { bay, window } = allWallStyles[style]
  const columns = Math.max(1, Math.floor((width(wall) - 0.2) / bay + 0.35))
  const perColumn = wall.tops.length / columns
  const half = (window.width / 2 / width(wall)) * wall.tops.length
  const heights = Array.from({ length: columns }, (_, column) => {
    const middle = (column + 0.5) * perColumn
    const start = Math.max(0, Math.floor(middle - half))
    return toSteps(Math.min(...wall.tops.subarray(start, Math.max(start + 1, Math.ceil(middle + half)))))
  })
  // One spare, because the shader has a rounded width and may count one column more.
  return [...heights, heights[columns - 1]]
}

/** Height of most of the wall, without stair towers and low ends. */
const usualHeight = ({ stepped, eaves, tops }: Wall) =>
  stepped ? tops.slice().sort()[tops.length >> 1] : Math.min(...eaves)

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

const NO_TOPS = new Float32Array(0)

const width = (wall: Wall) => wall.to - wall.from

/** The widest wall on the ground that is not shared; otherwise the widest of all. */
function mainWall(walls: Wall[]) {
  const standing = walls.filter((wall) => wall.base < 1 && usualHeight(wall) > 2)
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

/** @param firstTop where the heights per column of a stepped wall start in the table */
function writeTable(
  table: Uint16Array, wall: Wall, style: number, storey: number, building: number, firstTop: number,
) {
  const hasTops = wall.stepped && !wall.blank
  table.set(
    [
      toSteps(width(wall)),
      hasTops ? firstTop & 65535 : toSteps(wall.eaves[0]),
      hasTops ? firstTop >>> 16 : toSteps(wall.eaves[1]),
      toSteps(wall.base),
      toSteps(wall.peak),
      style + (wall.blank ? BLANK_WALL : 0) + (wall.door ? DOOR_WALL : 0) + (hasTops ? STEPPED_WALL : 0),
      toSteps(storey),
      randomOf(building),
    ],
    wall.number * FACE_VALUES,
  )
}
