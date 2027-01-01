import { classifyRings, VectorTile, type VectorTileFeature } from '@mapbox/vector-tile'
import earcut from 'earcut'
import { PbfReader } from 'pbf'
import surfaces, { type SurfaceName } from '../../data/surfaces'
import { surfaceOf } from './classify'

// Turns a BGT vector tile into one mesh, with its triangles in the order of painting: there are no
// heights, so what comes later covers what came before.

/** Positions in the mesh run from 0 to this across a tile; a step is about a centimetre. */
export const TILE_STEPS = 16384
/** Bytes: x and y (int16), then surface, opacity, direction (a half turn in 256 steps), unused */
export const VERTEX_BYTES = 8

export interface GroundMesh {
  vertices: ArrayBuffer
  indices: Uint32Array
  /** The indices start with those of the whole tile. After these come the same without thin lines. */
  fullCount: number
  hasWater: boolean
  /** x and y per street lamp, in the same steps */
  lamps: Int16Array
}

type Point = [number, number]
type Box = [number, number, number, number]

// Neighbouring tiles overlap a little, or the photo shines through the seam.
const OVERLAP = 8
const TILE_BOX: Box = [-OVERLAP, -OVERLAP, TILE_STEPS + OVERLAP, TILE_STEPS + OVERLAP]

const POLYGON_LAYERS = [
  'begroeidterreindeel', 'onbegroeidterreindeel', 'ondersteunendwegdeel', 'ondersteunendwaterdeel',
  'overbruggingsdeel', 'kunstwerkdeel', 'waterdeel', 'wegdeel', 'scheiding',
]

/** Order of painting within a level. An edge goes around its own surface, which then covers the inside. */
const PAINT = { bridge: 0, land: 1, quay: 2, water: 3, kerb: 4, road: 5, rail: 6, wall: 7, shade: 8 }
const PAINTS_PER_LEVEL = 16

const ROADS: SurfaceName[] = ['asphalt', 'brick', 'parking', 'cyclePath', 'cycleTiles', 'tramway']

// Metres
const KERB = 0.18
const QUAY = 0.45
const SHADE = 1.4 // along the foot of buildings
const SHADE_OPACITY = 0.42
const SHADE_DETAIL = 0.9 // smaller corners are left out, as the strip would fold over itself
const HALF_TRACK = 0.7175
const HALF_RAIL = 0.05

const numberOf = Object.fromEntries(Object.keys(surfaces).map((name, i) => [name, i])) as Record<SurfaceName, number>

/** @param metres the width of the tile */
export function readGround(file: ArrayBuffer, metres: number): GroundMesh {
  const { layers } = new VectorTile(new PbfReader(new Uint8Array(file)))
  const stepsPerMetre = TILE_STEPS / metres
  const shapes: Shape[] = []

  for (const name of POLYGON_LAYERS) {
    for (const { feature, level, toSteps } of featuresOf(layers[name])) {
      if (feature.type !== 3) continue
      const surface = surfaceOf(name, feature.properties)
      if (!surface) continue
      for (const rings of classifyRings(feature.loadGeometry()).map((polygon) => polygon.map(toSteps))) {
        const order = level * PAINTS_PER_LEVEL
        // Roads on both sides of a line hide the kerb between them, and so on.
        if (ROADS.includes(surface)) addEdge(order + PAINT.kerb, 'stone', rings, KERB)
        if (surface === 'water') addEdge(order + PAINT.quay, 'stone', rings, QUAY)
        addPolygon(order + paintOf(surface, name), surface, rings)
      }
    }
  }
  for (const { feature, level, toSteps } of featuresOf(layers.pand)) {
    if (feature.type !== 3) continue
    const order = level * PAINTS_PER_LEVEL + PAINT.shade
    for (const polygon of classifyRings(feature.loadGeometry())) {
      const rings = polygon.map((ring) => withoutSmallCorners(toSteps(ring), SHADE_DETAIL * stepsPerMetre))
      addEdge(order, 'shade', rings, SHADE, SHADE_OPACITY, 0)
    }
  }
  for (const { feature, level, toSteps } of featuresOf(layers.spoor)) {
    if (feature.type !== 2) continue
    for (const line of feature.loadGeometry().map(toSteps)) {
      for (const side of [-HALF_TRACK, HALF_TRACK]) {
        addStrip(level * PAINTS_PER_LEVEL + PAINT.rail, 'rail', line, false, side - HALF_RAIL, side + HALF_RAIL)
      }
    }
  }
  return { ...buildMesh(shapes), lamps: lampsOf(layers.paal) }

  function addPolygon(order: number, surface: SurfaceName, rings: Point[][]) {
    const [outer, ...holes] = rings.map((ring) => clip(ring, TILE_BOX))
    if (outer.length < 3) return
    const kept = [outer, ...holes.filter((hole) => hole.length >= 3)]
    const starts: number[] = []
    let count = 0
    for (const ring of kept) {
      if (count) starts.push(count)
      count += ring.length
    }
    const points = kept.flat()
    shapes.push({
      order, surface, points, triangles: earcut(points.flat(), starts), direction: directionOf(rings[0]),
    })
  }

  /** A strip along the outside of a polygon. */
  function addEdge(order: number, surface: SurfaceName, rings: Point[][], width: number, inner = 1, outer = 1) {
    for (const ring of rings) addStrip(order, surface, ring, true, 0, width, inner, outer)
  }

  /** A strip between two distances from a line, in metres; positive is to the outside of a ring. */
  function addStrip(
    order: number, surface: SurfaceName, line: Point[], closed: boolean,
    from: number, to: number, fromOpacity = 1, toOpacity = 1,
  ) {
    const points = withoutRepeats(line, closed)
    if (points.length < 2) return
    const near = offset(points, closed, from * stepsPerMetre)
    const far = offset(points, closed, to * stepsPerMetre)
    const isSoft = fromOpacity !== toOpacity
    for (let i = closed ? 0 : 1; i < points.length; i++) {
      const before = (i + points.length - 1) % points.length
      let quad = [near[before], near[i], far[i], far[before]]
      if (isOutside(quad)) continue
      // Clipping would lose the opacity of each corner. Soft strips may stick out a little.
      if (!isSoft) quad = clip(quad, TILE_BOX)
      else if (quad.flat().some((value) => Math.abs(value) > 32767)) continue // does not fit in int16
      if (quad.length < 3) continue
      shapes.push({
        order, surface, points: quad, triangles: fan(quad.length), direction: 0, isLine: true,
        opacities: isSoft ? [fromOpacity, fromOpacity, toOpacity, toOpacity] : undefined,
      })
    }
  }
}

interface Shape {
  order: number
  surface: SurfaceName
  points: Point[]
  triangles: number[]
  /** 0 to 1 for a half turn */
  direction: number
  opacities?: number[]
  /** Too thin to see from far away */
  isLine?: boolean
}

function* featuresOf(layer?: VectorTile['layers'][string]) {
  for (let i = 0; i < (layer?.length ?? 0); i++) {
    const feature: VectorTileFeature = layer!.feature(i)
    const level = Number(feature.properties.relatieve_hoogteligging ?? 0)
    if (level < 0) continue // tunnels
    const scale = TILE_STEPS / feature.extent
    const toSteps = (ring: { x: number; y: number }[]) =>
      ring.map(({ x, y }): Point => [x * scale, y * scale])
    yield { feature, level, toSteps }
  }
}

function paintOf(surface: SurfaceName, layer: string) {
  if (surface === 'water') return PAINT.water
  if (layer === 'overbruggingsdeel') return PAINT.bridge
  if (layer === 'scheiding') return PAINT.wall
  return ROADS.includes(surface) ? PAINT.road : PAINT.land
}

function lampsOf(layer?: VectorTile['layers'][string]) {
  const lamps: number[] = []
  for (const { feature, toSteps } of featuresOf(layer)) {
    if (feature.type !== 1 || feature.properties.plus_type !== 'lichtmast') continue
    const [[x, y]] = toSteps(feature.loadGeometry()[0])
    // Those just outside are also in the next tile.
    if (Math.min(x, y) >= 0 && Math.max(x, y) < TILE_STEPS) lamps.push(x, y)
  }
  return new Int16Array(lamps)
}

function buildMesh(shapes: Shape[]): Omit<GroundMesh, 'lamps'> {
  shapes.sort((a, b) => a.order - b.order)
  const vertices = new DataView(
    new ArrayBuffer(shapes.reduce((sum, { points }) => sum + points.length, 0) * VERTEX_BYTES),
  )
  const all: number[] = []
  const withoutLines: number[] = []
  let vertex = 0
  for (const { surface, points, triangles, direction, opacities, isLine } of shapes) {
    for (const corner of triangles) {
      all.push(vertex + corner)
      if (!isLine) withoutLines.push(vertex + corner)
    }
    points.forEach(([x, y], i) => {
      const at = vertex++ * VERTEX_BYTES
      vertices.setInt16(at, Math.round(x), true)
      vertices.setInt16(at + 2, Math.round(y), true)
      vertices.setUint8(at + 4, numberOf[surface])
      vertices.setUint8(at + 5, Math.round((opacities?.[i] ?? 1) * 255))
      vertices.setUint8(at + 6, Math.floor(direction * 256) % 256)
    })
  }
  return {
    vertices: vertices.buffer as ArrayBuffer,
    indices: new Uint32Array([...all, ...withoutLines]),
    fullCount: all.length,
    hasWater: shapes.some(({ surface }) => surface === 'water'),
  }
}

const fan = (corners: number) => Array.from({ length: corners - 2 }, (_, i) => [0, i + 1, i + 2]).flat()

const isOutside = (points: Point[]) =>
  [0, 1].some(
    (axis) =>
      points.every((point) => point[axis] < TILE_BOX[axis]) ||
      points.every((point) => point[axis] > TILE_BOX[axis + 2]),
  )

/** Cuts a ring off at the sides of a box (Sutherland-Hodgman). BGT polygons can be far larger than a tile. */
function clip(ring: Point[], box: Box): Point[] {
  let points = ring
  for (let side = 0; side < 4; side++) {
    const axis = side % 2
    const sign = side < 2 ? 1 : -1
    const inside = (point: Point) => (point[axis] - box[side]) * sign >= 0
    if (points.every(inside)) continue
    const kept: Point[] = []
    points.forEach((point, i) => {
      const before = points[(i + points.length - 1) % points.length]
      if (inside(point) !== inside(before)) {
        const t = (box[side] - before[axis]) / (point[axis] - before[axis])
        kept.push([before[0] + (point[0] - before[0]) * t, before[1] + (point[1] - before[1]) * t])
      }
      if (inside(point)) kept.push(point)
    })
    points = kept
  }
  return points
}

function withoutRepeats(line: Point[], closed: boolean) {
  const points = line.filter(([x, y], i) => i === 0 || x !== line[i - 1][0] || y !== line[i - 1][1])
  const [first, last] = [points[0], points[points.length - 1]]
  if (closed && points.length > 1 && first[0] === last[0] && first[1] === last[1]) points.pop()
  return points
}

function withoutSmallCorners(ring: Point[], size: number) {
  const kept: Point[] = []
  for (const point of ring) {
    const last = kept[kept.length - 1]
    if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) >= size) kept.push(point)
  }
  return kept
}

/** Moves a line sideways, keeping its corners joined. */
function offset(points: Point[], closed: boolean, distance: number): Point[] {
  if (distance === 0) return points
  const last = points.length - 1
  return points.map((point, i) => {
    const before = points[i > 0 ? i - 1 : closed ? last : 0]
    const after = points[i < last ? i + 1 : closed ? 0 : last]
    const a = sideOf(before, point) ?? sideOf(point, after)!
    const b = sideOf(point, after) ?? a
    // At most twice as far, or sharp corners would stick out.
    const stretch = distance / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1])
    return [point[0] + (a[0] + b[0]) * stretch, point[1] + (a[1] + b[1]) * stretch]
  })
}

/** Unit vector to the outside of an edge: vector tiles wind outer rings clockwise on screen. */
function sideOf(from: Point, to: Point): Point | undefined {
  const [x, y] = [to[0] - from[0], to[1] - from[1]]
  const length = Math.hypot(x, y)
  return length ? [y / length, -x / length] : undefined
}

/** Direction of the longest side, so that bricks and tiles follow the street. */
function directionOf(ring: Point[]) {
  let longest = 0
  let angle = 0
  for (let i = 1; i < ring.length; i++) {
    const [x, y] = [ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]]
    if (Math.hypot(x, y) <= longest) continue
    longest = Math.hypot(x, y)
    angle = Math.atan2(y, x)
  }
  return (angle / Math.PI + 1) % 1
}
