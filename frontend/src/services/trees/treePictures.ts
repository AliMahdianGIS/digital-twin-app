import type { BarkPicture, LeafPicture } from '../../data/treeForms'

// The pictures on the cards of a tree, drawn when the map starts instead of downloaded.
// Leaves are in greys, multiplied by the season's colour; wood has its own colours.
// The first row of a picture is the bottom of its card.

export type Picture = 'shadow' | 'branch' | BarkPicture | LeafPicture

export const PICTURE_SIZE = 128
const CENTRE = PICTURE_SIZE / 2
const WOOD_COLOUR = '#594d40'

type Context = CanvasRenderingContext2D

const painters: Record<Picture, (context: Context) => void> = {
  shadow: drawShadow,
  branch: drawBranch,
  bark: (context) => drawBark(context, WOOD_COLOUR, '#4a4035'),
  birchBark: (context) => drawBark(context, '#d5d2c8', '#4b4742'),
  pineBark: (context) => drawBark(context, '#8a5a3c', '#5d4231'),
  leaves: drawLeaves,
  strands: drawStrands,
  needles: drawNeedles,
}

/** In the order of the texture's layers. */
/** The leaves come last; the shader counts on it. */
export const PICTURES = Object.keys(painters) as Picture[]

export function drawPicture(picture: Picture) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = PICTURE_SIZE
  const context = canvas.getContext('2d')!
  context.lineCap = 'round'
  painters[picture](context)
  return canvas
}

/** Irregular values from 0 to 1, the same on every visit. */
const scatter = (i: number, seed: number) =>
  ((Math.sin(i * 127.1 + seed * 311.7) * 43758.5453) % 1) / 2 + 0.5

function grey(brightness: number) {
  const value = Math.round(brightness * 255)
  return `rgb(${value} ${value} ${value})`
}

/** Draws with the origin moved and turned. */
function drawAt(context: Context, x: number, y: number, angle: number, draw: () => void) {
  context.save()
  context.translate(x, y)
  context.rotate(angle)
  draw()
  context.restore()
}

/** Pointed at both ends; length and width are halves. */
function drawLeaf(context: Context, length: number, width: number) {
  context.beginPath()
  context.moveTo(-length, 0)
  context.quadraticCurveTo(0, -width * 2, length, 0)
  context.quadraticCurveTo(0, width * 2, -length, 0)
  context.fill()
}

/** A ragged clump of small leaves, from deep shade to full light, with gaps to look through. */
function drawLeaves(context: Context) {
  for (let leaf = 0; leaf < 300; leaf++) {
    const angle = scatter(leaf, 1) * Math.PI * 2
    const edge = 56 + 5 * Math.sin(angle * 5 + 1)
    const distance = scatter(leaf, 2) ** 0.75 * edge
    const x = CENTRE + Math.cos(angle) * distance
    const y = CENTRE + Math.sin(angle) * distance
    context.fillStyle = grey(0.25 + 0.75 * scatter(leaf, 3))
    drawAt(context, x, y, scatter(leaf, 4) * Math.PI, () => drawLeaf(context, 5.6, 2.5))
  }
}

/** Thin twigs hanging down, with narrow leaves on both sides. */
function drawStrands(context: Context) {
  for (let strand = 0; strand < 26; strand++) {
    const x = 6 + 116 * scatter(strand, 1)
    const bottom = 4 + 45 * scatter(strand, 2)
    context.fillStyle = grey(0.35 + 0.65 * scatter(strand, 3))
    const top = 122 - 40 * scatter(strand, 4)
    for (let leaf = 0; bottom + leaf * 5 < top; leaf++) {
      const y = bottom + leaf * 5
      const angle = -Math.PI / 2 + (leaf % 2 ? 0.45 : -0.45)
      drawAt(context, x + Math.sin(y * 0.06 + strand) * 3, y, angle, () => drawLeaf(context, 6, 1.6))
    }
  }
}

/** A ragged clump of short needled twigs. */
function drawNeedles(context: Context) {
  context.lineWidth = 1.5
  for (let twig = 0; twig < 85; twig++) {
    const angle = scatter(twig, 1) * Math.PI * 2
    const distance = scatter(twig, 2) ** 0.6 * 50
    const x = CENTRE + Math.cos(angle) * distance
    const y = CENTRE + Math.sin(angle) * distance
    context.strokeStyle = grey(0.25 + 0.75 * scatter(twig, 3))
    drawAt(context, x, y, angle + scatter(twig, 4) - 0.5, () => {
      context.beginPath()
      for (let needle = -9; needle <= 9; needle += 3) {
        context.moveTo(needle, 0)
        context.lineTo(needle + 5, 6)
        context.moveTo(needle, 0)
        context.lineTo(needle + 5, -6)
      }
      context.stroke()
    })
  }
}

/** Only the transparency counts: blotchy, and fading out towards the edges. */
function drawShadow(context: Context) {
  for (let blot = 0; blot < 60; blot++) {
    const angle = scatter(blot, 1) * Math.PI * 2
    const distance = Math.sqrt(scatter(blot, 2)) * 40
    const x = CENTRE + Math.cos(angle) * distance
    const y = CENTRE + 8 + Math.sin(angle) * distance
    const blur = context.createRadialGradient(x, y, 0, x, y, 20)
    blur.addColorStop(0, 'rgb(0 0 0 / 0.22)')
    blur.addColorStop(1, 'rgb(0 0 0 / 0)')
    context.fillStyle = blur
    context.fillRect(x - 20, y - 20, 40, 40)
  }
}

function drawBark(context: Context, colour: string, marks: string) {
  context.fillStyle = colour
  context.fillRect(0, 0, PICTURE_SIZE, PICTURE_SIZE)
  context.fillStyle = marks
  for (let mark = 0; mark < 34; mark++) {
    const width = 14 + 34 * scatter(mark, 1)
    const x = scatter(mark, 2) * PICTURE_SIZE - width / 2
    context.fillRect(x, scatter(mark, 3) * PICTURE_SIZE, width, 1.8)
  }
}

/** A bare branch growing from the middle of the bottom. */
function drawBranch(context: Context) {
  context.strokeStyle = WOOD_COLOUR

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

  drawTwig(CENTRE, 0, 0, 30, 4)
}
