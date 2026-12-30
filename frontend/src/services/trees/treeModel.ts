import type { TreeForm } from '../../data/treeForms'
import { PICTURES, type Picture } from './treePictures'

// The shape of one tree of height 1, built from flat cards. Every form has the same number of
// cards, so all trees can share one draw call whatever their form.

type Vector = [number, number, number]
type Corners<T> = [T, T, T, T]

/** Four corners per card, in the order of these picture coordinates: 00, 10, 11, 01. */
export const CORNERS_PER_CARD = 4
/**
 * Per corner: position (3), when it falls (1), normal (3), picture (1).
 * When it falls: SHADOW, WOOD, BRANCH, or for a leaf card from 0 (last) to 1 (first).
 * Picture: its number, plus the brightness as the fraction.
 */
export const FLOATS_PER_CORNER = 8
const SHADOW = -3
const WOOD = -2
const BRANCH = -1

const GOLDEN_ANGLE = 2.39996 // spreads points evenly around a circle
const TRUNK_SIDES = 4

export interface Detail {
  clumps: number
  leavesPerClump: number
  branchCards: number
  /** Fewer leaf cards have to be larger to fill the crown. */
  cardScale: number
}

/** The first card is the shadow, which is drawn separately. */
export const cardCount = ({ clumps, leavesPerClump, branchCards }: Detail) =>
  1 + TRUNK_SIDES + branchCards + clumps * leavesPerClump

export function buildTreeModel(form: TreeForm, detail: Detail) {
  return [
    ...buildShadow(form),
    ...buildTrunk(form),
    ...buildBranches(form, detail.branchCards),
    ...buildCrown(form, detail),
  ]
}

/** A soft patch on the ground from the trunk away from the sun, which stands in the south-east. */
function buildShadow({ crown, clump }: TreeForm) {
  const width = Math.max(...crown.map(([, radius]) => radius)) + clump
  const diagonal = Math.SQRT1_2
  const corner = (across: number, along: number): Vector =>
    [diagonal * (across - along), diagonal * (-across - along), 0]
  const up: Vector = [0, 0, 1]
  return buildCard(
    [corner(-width, -0.15), corner(width, -0.15), corner(width, 0.8), corner(-width, 0.8)],
    [up, up, up, up],
    SHADOW, 'shadow', 0.95,
  )
}

function buildTrunk({ bark, trunkRadius, trunkTop }: TreeForm) {
  return times(TRUNK_SIDES, (side) => {
    const start = (side * 2 * Math.PI) / TRUNK_SIDES
    const end = ((side + 1) * 2 * Math.PI) / TRUNK_SIDES
    const normal = pointAround((start + end) / 2, 1, 0)
    const top = trunkRadius * 0.2
    return buildCard(
      [
        pointAround(start, trunkRadius, 0),
        pointAround(end, trunkRadius, 0),
        pointAround(end, top, trunkTop),
        pointAround(start, top, trunkTop),
      ],
      [normal, normal, normal, normal],
      WOOD, bark, 0.95,
    )
  })
}

/** Cards with a branch each, from the trunk to the edge of the crown; the leaves mostly hide them. */
function buildBranches(form: TreeForm, branchCards: number) {
  const pointOnCrown = crownSampler(form)
  const lowest = form.crown[0][0] * 0.75
  return times(branchCards, (card) => {
    const angle = card * GOLDEN_ANGLE
    const { height, radius } = pointOnCrown((card + 0.5) / branchCards)
    const end = pointAround(angle, radius + form.clump * 0.6, height + form.clump * 0.3)
    const startHeight = Math.max(lowest, height - radius * form.branchRise)
    const start: Vector = [0, 0, Math.min(form.trunkTop, startHeight)]
    const along = subtract(end, start)
    const width = Math.hypot(...along) * 0.42
    // The card's width runs partly sideways and partly up, so it shows from above and aside.
    const out = normalise(along)
    const flat: Vector = [-Math.sin(angle), Math.cos(angle), 0]
    const across = combine(flat, Math.cos(card * 1.9), cross(out, flat), Math.sin(card * 1.9))
    const corner = (u: number, v: number) => combine(combine(start, 1, along, v), 1, across, u * width)
    return buildCard(
      [corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1)],
      [out, out, out, out],
      BRANCH, 'branch', 0.95,
    )
  })
}

/** Loose clumps of leaves at the ends of the branches, each made of cards in all directions. */
function buildCrown(form: TreeForm, { clumps, leavesPerClump, cardScale }: Detail) {
  const pointOnCrown = crownSampler(form)
  const bottom = form.crown[0][0] - form.clump
  const crownHeight = form.crown[form.crown.length - 1][0] + form.clump - bottom
  const middle: Vector = [0, 0, bottom + crownHeight * 0.45]
  const widest = Math.max(...form.crown.map(([, radius]) => radius))
  const hanging = form.leaves === 'strands'

  return times(clumps, (clump) => {
    const { height, radius } = pointOnCrown((clump + 0.5) / clumps)
    // Uneven places and sizes keep the outline from looking like a ball.
    const reach = radius * (0.75 + 0.45 * scatter(clump, 1))
    const centre = pointAround(clump * GOLDEN_ANGLE, reach, height + 0.05 * (scatter(clump, 2) - 0.5))
    const size = form.clump * (0.8 + 0.45 * scatter(clump, 3)) * (1 - form.taper * (1 - radius / widest))

    return times(leavesPerClump, (leaf) => {
      const seed = clump * leavesPerClump + leaf
      const up = 1 - (2 * (leaf + 0.5)) / leavesPerClump
      const out = pointAround(seed * GOLDEN_ANGLE, Math.sqrt(1 - up * up), up)
      const point = combine(centre, 1, squash(out, form.clumpHeight), size * 0.5)

      // Cards at any angle look like loose twigs; cards along the outside would look like scales.
      const facing: Vector = hanging
        ? normalise(pointAround(seed * GOLDEN_ANGLE, 1, 0.45))
        : normalise(combine(out, 0.55, randomDirection(seed), 1))
      const side = normalise(cross(Math.abs(facing[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], facing))
      const top = cross(facing, side)
      const spin = hanging ? 0 : seed * 1.7
      const across = combine(side, Math.cos(spin), top, Math.sin(spin))
      const along = combine(side, -Math.sin(spin), top, Math.cos(spin))
      const half = size * cardScale
      const corner = (u: number, v: number) =>
        combine(point, 1, squash(combine(across, u, along, v), form.clumpHeight), half)
      const corners: Corners<Vector> = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]

      // Shade every clump as a ball of its own, and the crown a little as one larger ball.
      const normals = corners.map((c) =>
        normalise(combine(normalise(subtract(c, centre)), 1, normalise(subtract(c, middle)), 0.6)),
      ) as Corners<Vector>
      const dropsAt = 0.01 + 0.98 * ((seed * 0.7549 + 0.5) % 1) // spread over the crown
      // Little light gets to the bottom of the crown and the underside of a clump.
      const light = 0.5 + 0.34 * ((point[2] - bottom) / crownHeight) + 0.12 * up
      return buildCard(corners, normals, dropsAt, form.leaves, Math.min(0.97, light))
    })
  })
}

/** Finds points on the crown's outline; share runs over its surface from bottom (0) to top (1). */
function crownSampler({ crown }: TreeForm) {
  const rings = crown.slice(1).map(([height, radius], i) => {
    const [height0, radius0] = crown[i]
    const length = Math.hypot(height - height0, radius - radius0)
    return { height0, radius0, height, radius, area: ((radius + radius0) / 2 + 0.03) * length }
  })
  const total = rings.reduce((sum, { area }) => sum + area, 0)
  return (share: number) => {
    let left = share * total
    let i = 0
    while (i < rings.length - 1 && left > rings[i].area) left -= rings[i++].area
    const { height0, radius0, height, radius, area } = rings[i]
    const t = left / area
    return { height: height0 + (height - height0) * t, radius: radius0 + (radius - radius0) * t }
  }
}

function buildCard(
  corners: Corners<Vector>,
  normals: Corners<Vector>,
  falls: number,
  picture: Picture,
  brightness: number,
) {
  const layer = PICTURES.indexOf(picture) + brightness
  return corners.flatMap((corner, i) => [...corner, falls, ...normals[i], layer])
}

/** Irregular values from 0 to 1, the same on every visit. */
const scatter = (i: number, seed: number) =>
  ((Math.sin(i * 127.1 + seed * 311.7) * 43758.5453) % 1) / 2 + 0.5

function randomDirection(i: number) {
  const up = scatter(i, 4) * 2 - 1
  return pointAround(scatter(i, 5) * Math.PI * 2, Math.sqrt(1 - up * up), up)
}

const squash = ([x, y, z]: Vector, height: number): Vector => [x, y, z * height]

const times = (count: number, build: (i: number) => number[]) =>
  Array.from({ length: count }, (_, i) => build(i)).flat()

const pointAround = (angle: number, radius: number, z: number): Vector =>
  [Math.cos(angle) * radius, Math.sin(angle) * radius, z]

/** a x s + b x t */
const combine = (a: Vector, s: number, b: Vector, t: number): Vector =>
  [a[0] * s + b[0] * t, a[1] * s + b[1] * t, a[2] * s + b[2] * t]

const subtract = (a: Vector, b: Vector) => combine(a, 1, b, -1)

const normalise = (a: Vector) => combine(a, 1 / Math.hypot(...a), a, 0)

const cross = (a: Vector, b: Vector): Vector =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
