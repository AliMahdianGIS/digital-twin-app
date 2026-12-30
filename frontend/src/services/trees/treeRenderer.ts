import type { TreeLooks } from '../../data/seasons'
import treeKinds, { pointedKinds } from '../../data/treeKinds'
import type TreeData from '../../entities/TreeData'
import type { Cell } from '../../entities/TreeData'
import { boxDepth, mercatorPerMetreAt, toPositionSteps } from './treeCamera'
import { POSITION_MAX } from './decodeTrees'
import { buildTreeModel, drawBranchTexture, drawLeafTexture, FLOATS_PER_VERTEX, VERTEX_LAYOUT } from './treeModel'
import { createTreeProgram } from './treeShaders'

// Draws the trees with WebGL2 instancing: one tree model, repeated per tree.

const MAX_TREES = 40_000
// Trees smaller than this on screen use the far model, which has far fewer triangles.
const FAR_PIXELS_PER_METRE = 1.2

type VertexRange = { first: number; count: number }
type VisibleCell = { cell: Cell; depth: number }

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
}

export type TreeRenderer = ReturnType<typeof createTreeRenderer>

/** Everything tied to the GL context; call dispose to free it. */
export function createTreeRenderer(gl: WebGL2RenderingContext, data: TreeData) {
  const program = createTreeProgram(gl)
  const vertexArray = gl.createVertexArray()
  gl.bindVertexArray(vertexArray)
  const model = uploadModels(gl, program)
  const trees = uploadTrees(gl, program, data)
  gl.bindVertexArray(null)
  const leafTexture = uploadTexture(gl, drawLeafTexture())
  const branchTexture = uploadTexture(gl, drawBranchTexture())
  const uniforms = {
    matrix: gl.getUniformLocation(program, 'u_matrix'),
    unitsPerMetre: gl.getUniformLocation(program, 'u_units_per_metre'),
    grow: gl.getUniformLocation(program, 'u_grow'),
    appear: gl.getUniformLocation(program, 'u_appear'),
    leafColours: gl.getUniformLocation(program, 'u_leaf_colours'),
    leafiness: gl.getUniformLocation(program, 'u_leafiness'),
    pointed: gl.getUniformLocation(program, 'u_pointed'),
    leaves: gl.getUniformLocation(program, 'u_leaves'),
    branches: gl.getUniformLocation(program, 'u_branches'),
  }

  function drawCell(cell: Cell, count: number, range: VertexRange) {
    // WebGL2 has no "first instance", so point the attributes at this cell's run.
    gl.vertexAttribPointer(
      trees.position, 2, gl.UNSIGNED_SHORT, false, 0, data.positionOffset(cell.first),
    )
    gl.vertexAttribPointer(
      trees.height, 1, gl.UNSIGNED_BYTE, false, 0, data.heightOffset(cell.first),
    )
    gl.vertexAttribPointer(
      trees.kind, 1, gl.UNSIGNED_BYTE, false, 0, data.kindOffset(cell.first),
    )
    gl.drawArraysInstanced(gl.TRIANGLES, range.first, range.count, count)
  }

  return {
    draw({ mapMatrix, latitude, grow, appear, looks }: TreeView) {
      const [, , areaWidth, areaHeight] = data.area
      const mercatorPerMetre = mercatorPerMetreAt(latitude)
      const matrix = toPositionSteps(mapMatrix, data.area, mercatorPerMetre)
      const stepsPerMetreX = (mercatorPerMetre / areaWidth) * POSITION_MAX
      const stepsPerMetreY = (mercatorPerMetre / areaHeight) * POSITION_MAX

      gl.useProgram(program)
      gl.uniformMatrix4fv(uniforms.matrix, false, new Float32Array(matrix))
      gl.uniform2f(uniforms.unitsPerMetre, stepsPerMetreX, stepsPerMetreY)
      gl.uniform1f(uniforms.grow, grow)
      gl.uniform1f(uniforms.appear, appear)
      gl.uniform3fv(uniforms.leafColours, treeKinds.flatMap((kind) => looks[kind].leaves.flat()))
      gl.uniform1fv(uniforms.leafiness, treeKinds.map((kind) => looks[kind].leafiness))
      gl.uniform1fv(uniforms.pointed, treeKinds.map((kind) => (pointedKinds.includes(kind) ? 1 : 0)))
      gl.uniform1i(uniforms.leaves, 0)
      gl.uniform1i(uniforms.branches, 1)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, branchTexture)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, leafTexture)
      gl.disable(gl.CULL_FACE) // leaf cards are seen from both sides
      gl.bindVertexArray(vertexArray)
      gl.bindBuffer(gl.ARRAY_BUFFER, trees.buffer)

      // Pixels per metre at depth 1; divide by a cell's depth to get its size on screen.
      const pixelScale =
        (Math.hypot(matrix[0], matrix[4]) * stepsPerMetreX * gl.drawingBufferWidth) / 2
      let treesLeft = MAX_TREES
      for (const { cell, depth } of findVisibleCells(data.cells, matrix)) {
        if (treesLeft <= 0) break
        const count = Math.min(cell.count, treesLeft)
        treesLeft -= count
        const isFar = depth > 0 && pixelScale / depth < FAR_PIXELS_PER_METRE
        drawCell(cell, count, isFar ? model.far : model.near)
      }
      gl.bindVertexArray(null)
    },

    dispose() {
      gl.deleteProgram(program)
      gl.deleteVertexArray(vertexArray)
      gl.deleteBuffer(model.buffer)
      gl.deleteBuffer(trees.buffer)
      gl.deleteTexture(leafTexture)
      gl.deleteTexture(branchTexture)
    },
  }
}

/** Cells in view, nearest first, so the tree limit drops far trees. */
function findVisibleCells(cells: Cell[], matrix: Float64Array) {
  const visible: VisibleCell[] = []
  for (const cell of cells) {
    const depth = boxDepth(matrix, cell.box)
    if (depth !== null) visible.push({ cell, depth })
  }
  return visible.sort((a, b) => a.depth - b.depth)
}

/** Puts the near and far model in one buffer and says which vertices belong to which. */
function uploadModels(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const nearModel = buildTreeModel(34, 0.15, 14)
  const farModel = buildTreeModel(8, 0.24, 5)
  const near: VertexRange = { first: 0, count: nearModel.length / FLOATS_PER_VERTEX }
  const far: VertexRange = { first: near.count, count: farModel.length / FLOATS_PER_VERTEX }

  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...nearModel, ...farModel]), gl.STATIC_DRAW)
  const floatBytes = Float32Array.BYTES_PER_ELEMENT
  for (const { name, size, offset } of VERTEX_LAYOUT) {
    const location = gl.getAttribLocation(program, name)
    gl.enableVertexAttribArray(location)
    gl.vertexAttribPointer(
      location, size, gl.FLOAT, false, FLOATS_PER_VERTEX * floatBytes, offset * floatBytes,
    )
  }
  return { buffer, near, far }
}

/** Per-tree attributes; drawCell points them at the right part of the buffer. */
function uploadTrees(gl: WebGL2RenderingContext, program: WebGLProgram, data: TreeData) {
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, data.buffer, gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'a_position')
  const height = gl.getAttribLocation(program, 'a_height')
  const kind = gl.getAttribLocation(program, 'a_kind')
  for (const location of [position, height, kind]) {
    gl.enableVertexAttribArray(location)
    gl.vertexAttribDivisor(location, 1)
  }
  return { buffer, position, height, kind }
}

function uploadTexture(gl: WebGL2RenderingContext, picture: HTMLCanvasElement) {
  const texture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  // MapLibre leaves these set between its own uploads; reset what matters here.
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  return texture
}
