// The shape of one tree of height 1, and the leaf picture on its crown.

type Vector = [number, number, number]
type Corners<T> = [T, T, T, T]

/** Shader input, number of floats and position within a vertex, in floats. */
export const VERTEX_LAYOUT = [
  { name: 'a_vertex', size: 3, offset: 0 },
  { name: 'a_uv', size: 2, offset: 3 },
  { name: 'a_normal', size: 3, offset: 5 },
  // WOOD, BRANCH, or for a leaf card when it falls: from 0 (last) to 1 (first).
  { name: 'a_leaf', size: 1, offset: 8 },
] as const
export const FLOATS_PER_VERTEX = 9
const WOOD = -2
const BRANCH = -1

const GOLDEN_ANGLE = 2.39996 // spreads points evenly around a circle or ball

const TRUNK_SIDES = 4
const TRUNK_BOTTOM_RADIUS = 0.022
const TRUNK_TOP_RADIUS = 0.012
const TRUNK_TOP = 0.6 // inside the crown

const BRANCH_CARD_SIZE = 0.14 // half the width of a branch card

const CROWN_CENTRE = 0.62
const CROWN_STRETCH = 1.15 // slightly taller than wide

const TEXTURE_SIZE = 128
const TEXTURE_LEAVES = 230

/** Vertices as laid out in VERTEX_LAYOUT. Card size is half the width of a leaf card. */
export function buildTreeModel(leafCards: number, cardSize: number, branchCards: number) {
  return [...buildTrunk(), ...buildBranches(branchCards), ...buildCrown(leafCards, cardSize)]
}

function buildTrunk() {
  const vertices: number[] = []
  for (let side = 0; side < TRUNK_SIDES; side++) {
    const start = (side * 2 * Math.PI) / TRUNK_SIDES
    const end = ((side + 1) * 2 * Math.PI) / TRUNK_SIDES
    const normal = pointAround((start + end) / 2, 1, 0)
    vertices.push(
      ...buildQuad(
        [
          pointAround(start, TRUNK_BOTTOM_RADIUS, 0),
          pointAround(end, TRUNK_BOTTOM_RADIUS, 0),
          pointAround(end, TRUNK_TOP_RADIUS, TRUNK_TOP),
          pointAround(start, TRUNK_TOP_RADIUS, TRUNK_TOP),
        ],
        [normal, normal, normal, normal],
        WOOD,
      ),
    )
  }
  return vertices
}

/** Cards with a branch each, from the trunk up into the crown; the leaves mostly hide them. */
function buildBranches(branchCards: number) {
  const vertices: number[] = []
  for (let card = 0; card < branchCards; card++) {
    const share = card / branchCards
    const angle = card * GOLDEN_ANGLE
    const slope = 0.65 + 0.8 * share // the higher on the trunk, the steeper
    const length = 0.32 + 0.06 * ((card * 0.618) % 1)
    const start = 0.34 + 0.22 * share
    const out = pointAround(angle, Math.cos(slope), Math.sin(slope))
    // The card's width runs partly sideways and partly up, so it shows from above and aside.
    const roll = card * 1.9
    const flat = pointAround(angle + Math.PI / 2, Math.cos(roll), 0)
    const lift = pointAround(angle, -Math.sin(slope) * Math.sin(roll), Math.cos(slope) * Math.sin(roll))

    const corner = (u: number, v: number): Vector => {
      const along = (axis: number) =>
        out[axis] * v * length + (flat[axis] + lift[axis]) * u * BRANCH_CARD_SIZE
      return [along(0), along(1), start + along(2)]
    }
    vertices.push(
      ...buildQuad([corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1)], [out, out, out, out], BRANCH),
    )
  }
  return vertices
}

/** Leaf cards spread over a slightly tall ball, each facing roughly outwards. */
function buildCrown(leafCards: number, cardSize: number) {
  const vertices: number[] = []
  for (let card = 0; card < leafCards; card++) {
    const corners = leafCardCorners(card, leafCards, cardSize)
    const dropsAt = 0.01 + 0.98 * ((card * 0.7549 + 0.5) % 1) // spread over the crown
    vertices.push(...buildQuad(corners, corners.map(crownNormal) as Corners<Vector>, dropsAt))
  }
  return vertices
}

function leafCardCorners(card: number, leafCards: number, cardSize: number): Corners<Vector> {
  const radius = 0.15 + 0.08 * ((card * 0.618) % 1) // uneven, to break up the outline
  const up = 1 - (2 * (card + 0.5)) / leafCards
  const ring = Math.sqrt(1 - up * up)
  const angle = card * GOLDEN_ANGLE
  const spin = card * 1.7

  // Directions from the crown centre to the card, and along the card's two sides.
  const out = pointAround(angle, ring, up)
  const side = [-Math.sin(angle), Math.cos(angle), 0]
  const top = [-up * Math.cos(angle), -up * Math.sin(angle), ring]

  const corner = (u: number, v: number): Vector => {
    const s = (u * Math.cos(spin) - v * Math.sin(spin)) * cardSize
    const t = (u * Math.sin(spin) + v * Math.cos(spin)) * cardSize
    const along = (axis: number) => out[axis] * radius + side[axis] * s + top[axis] * t
    return [along(0), along(1), CROWN_CENTRE + along(2) * CROWN_STRETCH]
  }
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
}

/** Points away from the crown centre, so the cards shade as one round shape. */
function crownNormal([x, y, z]: Vector): Vector {
  const length = Math.hypot(x, y, z - CROWN_CENTRE)
  return [x / length, y / length, (z - CROWN_CENTRE) / length]
}

function pointAround(angle: number, radius: number, z: number): Vector {
  return [Math.cos(angle) * radius, Math.sin(angle) * radius, z]
}

/** Two triangles covering the four corners. */
function buildQuad(corners: Corners<Vector>, normals: Corners<Vector>, leaf: number) {
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]]
  return [0, 1, 2, 0, 2, 3].flatMap((i) => [
    ...corners[i], ...uv[i], ...normals[i], leaf,
  ])
}

/** A clump of leaves: brightness in the colour channels, shape in alpha. */
export function drawLeafTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = TEXTURE_SIZE
  const context = canvas.getContext('2d')!
  const centre = TEXTURE_SIZE / 2
  for (let leaf = 0; leaf < TEXTURE_LEAVES; leaf++) {
    const angle = leaf * GOLDEN_ANGLE
    const distance = Math.sqrt(leaf / TEXTURE_LEAVES) * 54
    const shade = 165 + ((leaf * 53) % 90)
    context.fillStyle = `rgb(${shade} ${shade} ${shade})`
    context.beginPath()
    context.ellipse(
      centre + Math.cos(angle) * distance,
      centre + Math.sin(angle) * distance,
      7, 3.5, leaf * 1.3, 0, Math.PI * 2,
    )
    context.fill()
  }
  return canvas
}

/** A bare branch growing from the middle of the first row, for the branch cards. */
export function drawBranchTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = TEXTURE_SIZE
  const context = canvas.getContext('2d')!
  context.strokeStyle = 'white'
  context.lineCap = 'round'

  function drawTwig(x: number, y: number, angle: number, length: number, width: number) {
    const endX = x + Math.sin(angle) * length
    const endY = y + Math.cos(angle) * length
    context.lineWidth = width
    context.beginPath()
    context.moveTo(x, y)
    context.lineTo(endX, endY)
    context.stroke()
    if (length < 11) return
    drawTwig(endX, endY, angle - 0.42, length * 0.74, width * 0.7)
    drawTwig(endX, endY, angle + 0.34, length * 0.8, width * 0.74)
  }

  drawTwig(TEXTURE_SIZE / 2, 0, 0, 30, 4)
  return canvas
}
