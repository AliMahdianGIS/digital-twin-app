import type { Light } from '../../data/daylight'
import type { GroundLook } from '../../data/seasons'
import type { Box } from '../../entities/TreeData'
import { boxDepth, mercatorPerMetreAt, POSITION_MAX, toPositionSteps } from '../camera'
import { createLightSetter } from '../light/lightShader'
import type { StreetLamps } from '../light/streetLamps'
import { prefersReducedMotion } from '../motion'
import { isSmallScreen } from '../screen'
import { resetPixelStore } from '../webgl'
import {
  ATTRIBUTES,
  createFarProgram,
  createNearProgram,
  FACES_PER_ROW,
  wallStyleUniforms,
} from './buildingShaders'
import { FACE_VALUES } from './faceTable'
import { type BuildingMesh, HEIGHT_STEP, VERTEX_BYTES } from './readTile'
import { createRoofPhotos, PHOTO_LEVELS, PHOTO_MIN_ZOOM, PHOTO_SPAN } from './roofPhotos'
import { type Block, PARTS } from './splitMesh'
import type { BuildingTile } from './tileIndex'
import { createTileLoader } from './tileLoader'

// Keeps the building tiles near the camera on the GPU and draws the blocks in view. Blocks far
// away get a simpler shader and no small parts.

// A tile in the centre takes about 23 MB on the GPU and 8 MB to download.
const MAX_WANTED = isSmallScreen() ? 4 : 14
const MAX_KEPT = MAX_WANTED + 4 // so that turning around does not load them again
const MIN_PIXELS_PER_METRE = 0.15 // further away, buildings are too small to matter
const TALLEST_BUILDING = 160 // metres
// Below these sizes on screen, in CSS pixels per metre:
const FAR_BELOW = 0.8 // a window is a pixel, so walls get one colour and small parts go
const NO_EDGES_BELOW = 2.5 // the edge of a flat roof is less than a pixel
const RISE_MS = 700
const WHOLE_TILE: Box = [0, 0, POSITION_MAX, POSITION_MAX]

interface LoadedTile {
  vertexArray: WebGLVertexArrayObject
  vertices: WebGLBuffer
  indices: WebGLBuffer
  faces: WebGLTexture
  blocks: Block[]
  area: Float64Array
  shown: number // 0 flat, 1 full height
  lastUsed: number
}

export type BuildingView = {
  /** Map matrix, taking web mercator 0..1 */
  mapMatrix: ArrayLike<number>
  /** Map centre in web mercator 0..1 */
  centre: { x: number; y: number }
  /** Latitude of the map centre, in degrees */
  latitude: number
  zoom: number
  enabled: boolean
  /** Height of all buildings, from 0 to 1 (full height) */
  grow: number
  /** Milliseconds since the last frame */
  elapsed: number
  ground: GroundLook
  light: Light
}

export type BuildingRenderer = ReturnType<typeof createBuildingRenderer>

/** Everything tied to the GL context; call dispose to free it. */
export function createBuildingRenderer(gl: WebGL2RenderingContext, lamps: StreetLamps, repaint: () => void) {
  const near = prepareProgram(gl, createNearProgram(gl))
  const far = prepareProgram(gl, createFarProgram(gl))
  const loader = createTileLoader(repaint)
  const photos = createRoofPhotos(gl, repaint)
  const loaded = new Map<BuildingTile, LoadedTile>()
  let frame = 0

  function upload({ vertices, indices, blocks, faces, area }: BuildingMesh): LoadedTile {
    const vertexArray = gl.createVertexArray()
    const vertexBuffer = gl.createBuffer()
    const indexBuffer = gl.createBuffer()
    gl.bindVertexArray(vertexArray)
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
    for (const location of Object.values(ATTRIBUTES)) gl.enableVertexAttribArray(location)
    // The layout is described at VERTEX_BYTES.
    gl.vertexAttribPointer(ATTRIBUTES.a_position, 3, gl.UNSIGNED_SHORT, false, VERTEX_BYTES, 0)
    gl.vertexAttribPointer(ATTRIBUTES.a_along, 1, gl.UNSIGNED_SHORT, false, VERTEX_BYTES, 6)
    gl.vertexAttribPointer(ATTRIBUTES.a_normal, 3, gl.BYTE, true, VERTEX_BYTES, 8)
    gl.vertexAttribIPointer(ATTRIBUTES.a_face, 1, gl.UNSIGNED_INT, VERTEX_BYTES, 12)
    gl.bindVertexArray(null)
    return {
      vertexArray, vertices: vertexBuffer, indices: indexBuffer, faces: uploadFaces(gl, faces),
      blocks, area, shown: 0, lastUsed: frame,
    }
  }

  function free(tile: LoadedTile) {
    gl.deleteVertexArray(tile.vertexArray)
    gl.deleteBuffer(tile.vertices)
    gl.deleteBuffer(tile.indices)
    gl.deleteTexture(tile.faces)
  }

  /** Pixels per metre at depth 1 */
  const pixelScaleOf = (mapMatrix: ArrayLike<number>, mercatorPerMetre: number) =>
    (Math.hypot(mapMatrix[0], mapMatrix[4]) * mercatorPerMetre * gl.drawingBufferWidth) / 2

  /** The tiles to show, starting in the middle of the map. */
  function pickTiles(
    mapMatrix: ArrayLike<number>,
    centre: { x: number; y: number },
    mercatorPerMetre: number,
  ) {
    const pixelScale = pixelScaleOf(mapMatrix, mercatorPerMetre)
    return loader.tiles
      .flatMap((tile) => {
        const matrix = toPositionSteps(mapMatrix, tile.area, mercatorPerMetre)
        const depth = boxDepth(matrix, WHOLE_TILE, TALLEST_BUILDING)
        const isNear = depth !== null && (depth <= 0 || pixelScale / depth > MIN_PIXELS_PER_METRE * devicePixelRatio)
        return isNear ? [{ tile, distance: distanceTo(tile.area, centre) }] : []
      })
      .sort((a, b) => a.distance - b.distance)
      .slice(0, MAX_WANTED)
      .map(({ tile }) => tile)
  }

  function dropOldTiles() {
    const unused = [...loaded].filter(([, tile]) => tile.lastUsed !== frame)
    unused.sort(([, a], [, b]) => a.lastUsed - b.lastUsed)
    for (const [key, tile] of unused.slice(0, Math.max(0, loaded.size - MAX_KEPT))) {
      free(tile)
      loaded.delete(key)
    }
  }

  return {
    draw({ mapMatrix, centre, latitude, zoom, enabled, grow, elapsed, ground, light }: BuildingView) {
      // Turned off: let the buildings sink, then do nothing.
      if (!enabled && ![...loaded.values()].some((tile) => tile.shown > 0)) {
        loader.request([])
        return
      }
      frame++
      const mercatorPerMetre = mercatorPerMetreAt(latitude)
      const wanted = pickTiles(mapMatrix, centre, mercatorPerMetre)
      loader.request(enabled ? wanted.filter((tile) => !loaded.has(tile)) : [])
      // One per frame, as sending a tile to the GPU takes a moment.
      const next = loader.takeReady()
      if (next) {
        loaded.set(next.tile, upload(next.mesh))
        repaint()
      }

      const visible = wanted.flatMap((key) => loaded.get(key) ?? [])
      if (visible.length === 0) return
      photos.update(centre.x, centre.y, zoom)

      // Count photo tiles from a place nearby, or the numbers get too large for the GPU. A multiple
      // of the square's size on every level, so that tiles keep their place in the texture.
      const tiles = 2 ** PHOTO_MIN_ZOOM
      const originX = Math.floor((centre.x * tiles) / PHOTO_SPAN) * PHOTO_SPAN
      const originY = Math.floor((centre.y * tiles) / PHOTO_SPAN) * PHOTO_SPAN
      const starts = photos.starts.map(
        (start, i) => start - (i % 2 ? originY : originX) * 2 ** Math.floor(i / 2),
      )

      const pixelScale = pixelScaleOf(mapMatrix, mercatorPerMetre) / devicePixelRatio
      const step = prefersReducedMotion() ? 1 : elapsed / RISE_MS
      const drawings = visible.flatMap((tile) => {
        const target = enabled ? 1 : 0
        if (tile.shown !== target) {
          tile.shown = target ? Math.min(1, tile.shown + step) : Math.max(0, tile.shown - step)
          repaint()
        }
        tile.lastUsed = frame
        if (tile.shown === 0) return []
        const matrix = toPositionSteps(mapMatrix, tile.area, mercatorPerMetre)
        return [{ tile, matrix, ...pickRanges(tile.blocks, matrix, pixelScale) }]
      })

      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, photos.texture)
      gl.disable(gl.BLEND)
      // Nobody sees the inside of a building.
      gl.enable(gl.CULL_FACE)
      gl.cullFace(gl.BACK)
      gl.frontFace(gl.CCW)
      // Near ones first: what they hide costs no shading.
      for (const { program, uniforms, setLight, detail } of [
        { ...near, detail: 'nearRanges' },
        { ...far, detail: 'farRanges' },
      ] as const) {
        gl.useProgram(program)
        setLight(light, lamps, { x: originX / tiles, y: originY / tiles, width: 1 / tiles, height: 1 / tiles })
        gl.uniform1f(uniforms.lit, light.windows)
        gl.activeTexture(gl.TEXTURE1) // each tile has its own table
        gl.uniform1i(uniforms.photos, 0)
        gl.uniform1i(uniforms.faces, 1)
        gl.uniform2fv(uniforms.photoStarts, starts, 0, PHOTO_LEVELS * 2)
        gl.uniform3f(
          uniforms.tint,
          ground['raster-saturation'],
          (ground['raster-hue-rotate'] * Math.PI) / 180,
          ground['raster-brightness-max'],
        )
        for (const { tile, matrix, [detail]: ranges } of drawings) {
          if (ranges.length === 0) continue
          const [west, north, width, height] = tile.area
          gl.uniformMatrix4fv(uniforms.matrix, false, new Float32Array(matrix))
          gl.uniform2f(
            uniforms.metres,
            width / mercatorPerMetre / POSITION_MAX,
            height / mercatorPerMetre / POSITION_MAX,
          )
          gl.uniform1f(uniforms.rise, grow * (1 - (1 - tile.shown) ** 3)) // slows down at the end
          gl.uniform4f(
            uniforms.photoArea,
            west * tiles - originX,
            north * tiles - originY,
            (width * tiles) / POSITION_MAX,
            (height * tiles) / POSITION_MAX,
          )
          gl.bindTexture(gl.TEXTURE_2D, tile.faces)
          gl.bindVertexArray(tile.vertexArray)
          for (const [first, count] of ranges) {
            gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * Uint32Array.BYTES_PER_ELEMENT)
          }
        }
      }
      gl.bindVertexArray(null)
      // Tiles out of view cannot be seen sinking.
      if (!enabled) for (const tile of loaded.values()) if (tile.lastUsed !== frame) tile.shown = 0
      dropOldTiles()
    },

    dispose() {
      loader.dispose()
      photos.dispose()
      for (const tile of loaded.values()) free(tile)
      gl.deleteProgram(near.program)
      gl.deleteProgram(far.program)
    },
  }
}

/** Looks up the uniforms and fills in the styles of walls, which never change. */
function prepareProgram(gl: WebGL2RenderingContext, program: WebGLProgram) {
  gl.useProgram(program)
  for (const [name, values] of Object.entries(wallStyleUniforms)) {
    gl.uniform4fv(gl.getUniformLocation(program, name), values) // ignored if the program has no such uniform
  }
  return {
    program,
    setLight: createLightSetter(gl, program),
    uniforms: {
      matrix: gl.getUniformLocation(program, 'u_matrix'),
      metres: gl.getUniformLocation(program, 'u_metres'),
      rise: gl.getUniformLocation(program, 'u_rise'),
      photoArea: gl.getUniformLocation(program, 'u_photo_area'),
      photoStarts: gl.getUniformLocation(program, 'u_photo_starts'),
      photos: gl.getUniformLocation(program, 'u_photos'),
      faces: gl.getUniformLocation(program, 'u_faces'),
      lit: gl.getUniformLocation(program, 'u_lit'),
      tint: gl.getUniformLocation(program, 'u_tint'),
    },
  }
}

/** The stretches of indices to draw with each program: first index and count. */
function pickRanges(blocks: Block[], matrix: Float64Array, pixelScale: number) {
  const nearRanges: [number, number][] = []
  const farRanges: [number, number][] = []
  const seen = blocks.flatMap(({ box, highest, ranges }) => {
    const depth = boxDepth(matrix, box, highest * HEIGHT_STEP)
    if (depth === null) return []
    return [{ ranges, pixelsPerMetre: depth <= 0 ? Infinity : pixelScale / depth }]
  })
  const add = (list: [number, number][], [first, count]: [number, number]) => {
    if (count === 0) return
    const last = list[list.length - 1]
    // Blocks that follow each other take one draw call.
    if (last && last[0] + last[1] === first) last[1] += count
    else list.push([first, count])
  }
  for (let part = 0; part < PARTS; part++) {
    for (const { ranges, pixelsPerMetre } of seen) {
      if (pixelsPerMetre < FAR_BELOW) {
        if (part === 0) add(farRanges, ranges[part])
      } else if (part < 2 || pixelsPerMetre > NO_EDGES_BELOW) {
        add(nearRanges, ranges[part])
      }
    }
  }
  return { nearRanges, farRanges }
}

/** The table of walls and roofs as a texture, two pixels per face, for the vertex shader to look up. */
function uploadFaces(gl: WebGL2RenderingContext, faces: Uint16Array) {
  const width = (FACES_PER_ROW * FACE_VALUES) / 4 // a pixel holds 4 values
  const rows = Math.ceil(faces.length / FACE_VALUES / FACES_PER_ROW)
  const pixels = new Uint16Array(width * rows * 4)
  pixels.set(faces)
  const texture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  resetPixelStore(gl)
  gl.texImage2D(
    gl.TEXTURE_2D, 0, gl.RGBA16UI, width, rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, pixels,
  )
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  return texture
}

/** From a point to the nearest edge of an area; 0 inside it. */
function distanceTo([west, north, width, height]: Float64Array, { x, y }: { x: number; y: number }) {
  return Math.hypot(
    Math.max(west - x, 0, x - west - width),
    Math.max(north - y, 0, y - north - height),
  )
}
