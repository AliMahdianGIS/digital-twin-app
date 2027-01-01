import type { Light } from '../../data/daylight'
import type { TreeLooks } from '../../data/seasons'
import treeForms from '../../data/treeForms'
import treeKinds from '../../data/treeKinds'
import type TreeData from '../../entities/TreeData'
import type { Cell } from '../../entities/TreeData'
import { boxDepth, mercatorPerMetreAt, POSITION_MAX, toPositionSteps } from '../camera'
import { createLightSetter } from '../light/lightShader'
import type { StreetLamps } from '../light/streetLamps'
import { resetPixelStore } from '../webgl'
import { buildTreeModel, cardCount, CORNERS_PER_CARD, type Detail, FLOATS_PER_CORNER } from './treeModel'
import { drawPicture, PICTURE_SIZE, PICTURES } from './treePictures'
import { createTreeProgram } from './treeShaders'

// Draws the trees with WebGL2 instancing. The models of all forms are in one texture, where the
// vertex shader looks up the form of each tree. So a group of trees takes one draw call for shadows and one for trees.

const MAX_TREES = 40_000
const TALLEST_TREE = 30 // metres

/**
 * Models from near to far; a tree gets the first one it is large enough for, in pixels per metre.
 * The fewer cards, the larger they are, so that the crown stays equally full.
 */
const MODELS: { from: number; detail: Detail }[] = [
  { from: 3.5, detail: { clumps: 10, leavesPerClump: 5, branchCards: 10, cardScale: 0.95 } },
  { from: 1.2, detail: { clumps: 9, leavesPerClump: 3, branchCards: 7, cardScale: 1.12 } },
  { from: 0.8, detail: { clumps: 6, leavesPerClump: 2, branchCards: 4, cardScale: 1.35 } },
  { from: 0, detail: { clumps: 6, leavesPerClump: 1, branchCards: 3, cardScale: 1.6 } },
]

const totalCards = MODELS.reduce((sum, { detail }) => sum + cardCount(detail), 0)

/** Part of the index buffer; start is in bytes. */
type IndexRange = { start: number; count: number }
/** The first trees of a cell; depth is the distance from the camera. */
type Run = { cell: Cell; depth: number; count: number }

export type TreeView = {
  /** Map matrix, taking web mercator 0..1 */
  mapMatrix: ArrayLike<number>
  /** Latitude of the map centre, in degrees */
  latitude: number
  /** Size of the trees, from 0 to 1 (full height) */
  grow: number
  /** Progress of the appear animation, from 0 (hidden) to 1 (all full-grown) */
  appear: number
  /** Leaf colours and how bare the crowns are, per kind of tree */
  looks: TreeLooks
  light: Light
}

export type TreeRenderer = ReturnType<typeof createTreeRenderer>

/** Everything tied to the GL context; call dispose to free it. */
export function createTreeRenderer(gl: WebGL2RenderingContext, data: TreeData, lamps: StreetLamps) {
  const program = createTreeProgram(gl)
  const setLight = createLightSetter(gl, program)
  const vertexArray = gl.createVertexArray()
  gl.bindVertexArray(vertexArray)
  const indices = uploadIndices(gl)
  const trees = uploadTrees(gl, program, data)
  gl.bindVertexArray(null)
  const models = uploadModels(gl)
  const pictures = uploadPictures(gl)
  const uniforms = {
    matrix: gl.getUniformLocation(program, 'u_matrix'),
    unitsPerMetre: gl.getUniformLocation(program, 'u_units_per_metre'),
    grow: gl.getUniformLocation(program, 'u_grow'),
    appear: gl.getUniformLocation(program, 'u_appear'),
    leafColours: gl.getUniformLocation(program, 'u_leaf_colours'),
    leafiness: gl.getUniformLocation(program, 'u_leafiness'),
    pictures: gl.getUniformLocation(program, 'u_pictures'),
    models: gl.getUniformLocation(program, 'u_models'),
    shadows: gl.getUniformLocation(program, 'u_shadows'),
    smoothEdges: gl.getUniformLocation(program, 'u_smooth_edges'),
  }

  const antialiased = gl.getParameter(gl.SAMPLES) > 1

  function drawCell(cell: Cell, count: number, range: IndexRange) {
    // WebGL2 has no "first instance", so point the attributes at this cell's run.
    gl.vertexAttribPointer(
      trees.position, 2, gl.UNSIGNED_SHORT, false, 0, data.positionOffset(cell.first),
    )
    gl.vertexAttribPointer(
      trees.height, 1, gl.UNSIGNED_BYTE, false, 0, data.heightOffset(cell.first),
    )
    gl.vertexAttribPointer(
      trees.style, 1, gl.UNSIGNED_BYTE, false, 0, data.styleOffset(cell.first),
    )
    gl.drawElementsInstanced(gl.TRIANGLES, range.count, gl.UNSIGNED_SHORT, range.start, count)
  }

  return {
    draw({ mapMatrix, latitude, grow, appear, looks, light }: TreeView) {
      const [west, north, areaWidth, areaHeight] = data.area
      const mercatorPerMetre = mercatorPerMetreAt(latitude)
      const matrix = toPositionSteps(mapMatrix, data.area, mercatorPerMetre)
      const stepsPerMetreX = (mercatorPerMetre / areaWidth) * POSITION_MAX
      const stepsPerMetreY = (mercatorPerMetre / areaHeight) * POSITION_MAX

      gl.useProgram(program)
      setLight(light, lamps, {
        x: west, y: north, width: areaWidth / POSITION_MAX, height: areaHeight / POSITION_MAX,
      })
      gl.uniformMatrix4fv(uniforms.matrix, false, new Float32Array(matrix))
      gl.uniform2f(uniforms.unitsPerMetre, stepsPerMetreX, stepsPerMetreY)
      gl.uniform1f(uniforms.grow, grow)
      gl.uniform1f(uniforms.appear, appear)
      gl.uniform3fv(uniforms.leafColours, treeKinds.flatMap((kind) => looks[kind].leaves.flat()))
      gl.uniform1fv(uniforms.leafiness, treeKinds.map((kind) => looks[kind].leafiness))
      gl.uniform1i(uniforms.pictures, 0)
      gl.uniform1i(uniforms.models, 1)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, models)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, pictures)
      gl.disable(gl.CULL_FACE) // leaf cards are seen from both sides
      gl.bindVertexArray(vertexArray)
      gl.bindBuffer(gl.ARRAY_BUFFER, trees.buffer)

      // Pixels per metre at depth 1; divide by a cell's depth to get its size on screen.
      const pixelScale =
        (Math.hypot(matrix[0], matrix[4]) * stepsPerMetreX * gl.drawingBufferWidth) / 2
      const runs = pickTrees(data.cells, matrix)

      // Shadows first and without depth, so they lie under all trees and blend with each other.
      gl.uniform1i(uniforms.shadows, 1)
      gl.uniform1i(uniforms.smoothEdges, 0)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthMask(false)
      for (const { cell, count } of runs) drawCell(cell, count, indices.shadow)

      gl.uniform1i(uniforms.shadows, 0)
      gl.uniform1i(uniforms.smoothEdges, antialiased ? 1 : 0)
      // Colours replace what is behind; only alpha adds up, so the page never shines through.
      gl.blendFuncSeparate(gl.ONE, gl.ZERO, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthMask(true)
      if (antialiased) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
      for (const { cell, count, depth } of runs) {
        const pixelsPerMetre = depth > 0 ? pixelScale / depth : Infinity
        drawCell(cell, count, indices.models[MODELS.findIndex(({ from }) => pixelsPerMetre >= from)])
      }
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
      gl.bindVertexArray(null)
    },

    dispose() {
      gl.deleteProgram(program)
      gl.deleteVertexArray(vertexArray)
      gl.deleteBuffer(indices.buffer)
      gl.deleteBuffer(trees.buffer)
      gl.deleteTexture(models)
      gl.deleteTexture(pictures)
    },
  }
}

/** Trees in view, nearest cells first, so the tree limit drops far trees. */
function pickTrees(cells: Cell[], matrix: Float64Array) {
  const runs: Run[] = []
  for (const cell of cells) {
    const depth = boxDepth(matrix, cell.box, TALLEST_TREE)
    if (depth !== null) runs.push({ cell, depth, count: cell.count })
  }
  runs.sort((a, b) => a.depth - b.depth)
  let treesLeft = MAX_TREES
  for (const run of runs) {
    run.count = Math.min(run.count, treesLeft)
    treesLeft -= run.count
  }
  return runs.filter(({ count }) => count > 0)
}

/** Two triangles per card, sharing corners so the GPU works out each corner once. */
function uploadIndices(gl: WebGL2RenderingContext) {
  const cards = MODELS.map(({ detail }) => cardCount(detail))
  const indices = Array.from({ length: totalCards }, (_, card) =>
    [0, 1, 2, 0, 2, 3].map((corner) => card * CORNERS_PER_CARD + corner),
  ).flat()
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW)
  // Each model starts with the card of its shadow; one of those is enough.
  const range = (firstCard: number, cards: number): IndexRange => ({
    start: firstCard * 6 * Uint16Array.BYTES_PER_ELEMENT,
    count: cards * 6,
  })
  let first = 0
  return {
    buffer,
    shadow: range(0, 1),
    models: cards.map((count) => {
      const model = range(first + 1, count - 1)
      first += count
      return model
    }),
  }
}

/** One row per form: the corners of its models, in the order of MODELS. */
function uploadModels(gl: WebGL2RenderingContext) {
  const rows = treeForms.map((form) => MODELS.flatMap(({ detail }) => buildTreeModel(form, detail)))
  const corners = totalCards * CORNERS_PER_CARD
  const width = (corners * FLOATS_PER_CORNER) / 4 // a pixel holds 4 floats
  const texture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  resetPixelStore(gl)
  gl.texImage2D(
    gl.TEXTURE_2D, 0, gl.RGBA32F, width, rows.length, 0, gl.RGBA, gl.FLOAT, new Float32Array(rows.flat()),
  )
  // Without mipmaps a texture needs this, or it reads as black.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  return texture
}

/** Per-tree attributes; drawCell points them at the right part of the buffer. */
function uploadTrees(gl: WebGL2RenderingContext, program: WebGLProgram, data: TreeData) {
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, data.buffer, gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'a_position')
  const height = gl.getAttribLocation(program, 'a_height')
  const style = gl.getAttribLocation(program, 'a_style')
  for (const location of [position, height, style]) {
    gl.enableVertexAttribArray(location)
    gl.vertexAttribDivisor(location, 1)
  }
  return { buffer, position, height, style }
}

/** All leaves and bark as layers of one texture, so there is no switching between textures. */
function uploadPictures(gl: WebGL2RenderingContext) {
  const target = gl.TEXTURE_2D_ARRAY
  const texture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(target, texture)
  resetPixelStore(gl)
  // The shader divides by alpha again; without this, the edges of leaves come out too bright.
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  const mipmaps = Math.log2(PICTURE_SIZE) + 1
  gl.texStorage3D(target, mipmaps, gl.RGBA8, PICTURE_SIZE, PICTURE_SIZE, PICTURES.length)
  PICTURES.forEach((picture, layer) => {
    gl.texSubImage3D(
      target, 0, 0, 0, layer, PICTURE_SIZE, PICTURE_SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, drawPicture(picture),
    )
  })
  resetPixelStore(gl)
  gl.generateMipmap(target)
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return texture
}
