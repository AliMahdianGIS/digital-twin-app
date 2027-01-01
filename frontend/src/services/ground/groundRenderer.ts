import type { Light } from '../../data/daylight'
import type { Box } from '../../entities/TreeData'
import type { Waves } from '../../data/waves'
import { boxDepth, CITY, eyePosition, MERCATOR_PER_METRE, POSITION_MAX, toPositionSteps } from '../camera'
import { createLightSetter } from '../light/lightShader'
import type { StreetLamps } from '../light/streetLamps'
import { prefersReducedMotion } from '../motion'
import { isSmallScreen } from '../screen'
import { createGroundLoader, GROUND_ZOOM, type GroundTile } from './groundLoader'
import { uploadGroundPatterns } from './groundPatterns'
import { ATTRIBUTES, createGroundProgram, SURFACE_COUNT, surfacePatterns } from './groundShaders'
import { type GroundMesh, TILE_STEPS, VERTEX_BYTES } from './readGround'

// Keeps the ground tiles around the map centre on the GPU and draws those in view.

const RADIUS = isSmallScreen() ? 450 : 900 // metres
const MAX_KEPT = isSmallScreen() ? 50 : 140
const NO_LINES_BELOW = 0.9 // CSS pixels per metre; the shader has faded thin lines by then
const WAVES_ABOVE = 2 // CSS pixels per metre; waves of normal length are too small to see below this
const WAVE_FRAME_MS = 33 // flowing water redraws the whole map, so not at full speed
const UPLOADS_PER_FRAME = 4
const APPEAR_MS = 450
const TILES = 2 ** GROUND_ZOOM
const WHOLE_TILE: Box = [0, 0, TILE_STEPS, TILE_STEPS]

// Patterns are laid out from a fixed place in metres, so that they never slide over the ground.
const ORIGIN = { x: CITY.x * TILES, y: CITY.y * TILES }
const TILE_METRES = 1 / TILES / MERCATOR_PER_METRE

interface LoadedTile {
  vertexArray: WebGLVertexArrayObject
  buffers: WebGLBuffer[]
  fullCount: number // indices of the whole tile
  plainCount: number // the ones after that, without thin lines
  hasWater: boolean
  shown: number // 0 invisible, 1 covers the photo
  lastUsed: number
}

export interface GroundView {
  /** Map matrix, taking web mercator 0..1 */
  mapMatrix: ArrayLike<number>
  /** Map centre in web mercator 0..1 */
  centre: { x: number; y: number }
  opacity: number
  /** Two colours per surface, as r, g, b */
  colours: Float32Array
  light: Light
  waves: Waves
  /** Milliseconds since the last frame */
  elapsed: number
}

export type GroundRenderer = ReturnType<typeof createGroundRenderer>

/** Everything tied to the GL context; call dispose to free it. */
export function createGroundRenderer(gl: WebGL2RenderingContext, lamps: StreetLamps, repaint: () => void) {
  const program = createGroundProgram(gl)
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const uniforms = {
    matrix: uniform('u_matrix'),
    origin: uniform('u_origin'),
    colours: uniform('u_colours'),
    eye: uniform('u_eye'),
    centre: uniform('u_centre'),
    opacity: uniform('u_opacity'),
    time: uniform('u_time'),
    waves: uniform('u_waves'),
  }
  const setLight = createLightSetter(gl, program)
  gl.useProgram(program)
  gl.uniform2fv(uniform('u_patterns'), surfacePatterns)
  gl.uniform1f(uniform('u_metres'), TILE_METRES / TILE_STEPS)
  gl.uniform1f(uniform('u_radius'), RADIUS)
  gl.uniform1i(uniform('u_textures'), 0)
  let patterns: WebGLTexture | undefined // nothing is drawn until the worker has made them
  const loader = createGroundLoader(
    TILE_METRES,
    (pixels) => {
      patterns = uploadGroundPatterns(gl, pixels)
      repaint()
    },
    repaint,
  )
  const loaded = new Map<string, LoadedTile | null>() // null where the BGT has nothing
  let frame = 0
  let time = 0
  let nextWave: ReturnType<typeof setTimeout> | undefined

  function upload({ vertices, indices, fullCount, hasWater }: GroundMesh): LoadedTile {
    const vertexArray = gl.createVertexArray()
    const buffers = [gl.createBuffer(), gl.createBuffer()]
    gl.bindVertexArray(vertexArray)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0])
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1])
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
    for (const location of Object.values(ATTRIBUTES)) gl.enableVertexAttribArray(location)
    // The layout is described at VERTEX_BYTES.
    gl.vertexAttribPointer(ATTRIBUTES.a_position, 2, gl.SHORT, false, VERTEX_BYTES, 0)
    gl.vertexAttribIPointer(ATTRIBUTES.a_paint, 4, gl.UNSIGNED_BYTE, VERTEX_BYTES, 4)
    gl.bindVertexArray(null)
    return {
      vertexArray, buffers, fullCount, plainCount: indices.length - fullCount, hasWater, shown: 0,
      lastUsed: frame,
    }
  }

  function free(tile: LoadedTile | null) {
    if (!tile) return
    gl.deleteVertexArray(tile.vertexArray)
    for (const buffer of tile.buffers) gl.deleteBuffer(buffer)
  }

  /** Hands the lamps of a tile to the layers that draw their light. */
  function addLamps(key: string, steps: Int16Array) {
    const metres = new Float32Array(steps.length)
    key.split('/').forEach((tile, axis) => {
      const start = (Number(tile) - (axis ? ORIGIN.y : ORIGIN.x)) * TILE_METRES
      for (let i = axis; i < steps.length; i += 2) metres[i] = start + (steps[i] * TILE_METRES) / TILE_STEPS
    })
    lamps.add(key, metres)
  }

  const matrixOf = ({ x, y }: GroundTile, mapMatrix: ArrayLike<number>) => {
    const size = POSITION_MAX / TILE_STEPS / TILES
    const area = new Float64Array([x / TILES, y / TILES, size, size])
    return toPositionSteps(mapMatrix, area, MERCATOR_PER_METRE)
  }

  /** The tiles in view within the radius, starting in the middle of the map. */
  function pickTiles(mapMatrix: ArrayLike<number>, x: number, y: number) {
    const reach = RADIUS / TILE_METRES
    const tiles: (GroundTile & { matrix: Float64Array; distance: number; depth: number })[] = []
    for (let row = Math.floor(y - reach); row <= y + reach; row++) {
      for (let column = Math.floor(x - reach); column <= x + reach; column++) {
        const distance = Math.hypot(
          Math.max(column - x, 0, x - column - 1),
          Math.max(row - y, 0, y - row - 1),
        )
        if (distance > reach) continue
        const tile = { key: `${column}/${row}`, x: column, y: row }
        const matrix = matrixOf(tile, mapMatrix)
        const depth = boxDepth(matrix, WHOLE_TILE, 0)
        if (depth !== null) tiles.push({ ...tile, matrix, distance, depth })
      }
    }
    return tiles.sort((a, b) => a.distance - b.distance)
  }

  function dropOldTiles() {
    if (loaded.size <= MAX_KEPT) return
    const unused = [...loaded].filter(([, tile]) => tile?.lastUsed !== frame)
    unused.sort(([, a], [, b]) => (a?.lastUsed ?? 0) - (b?.lastUsed ?? 0))
    for (const [key, tile] of unused.slice(0, loaded.size - MAX_KEPT)) {
      free(tile)
      lamps.remove(key)
      loaded.delete(key)
    }
  }

  return {
    /** Stops downloading, for when the ground is not shown. */
    pause() {
      clearTimeout(nextWave)
      loader.request([])
    },

    draw({ mapMatrix, centre, opacity, colours, light, waves, elapsed }: GroundView) {
      frame++
      clearTimeout(nextWave)
      if (!prefersReducedMotion()) time = (time + (elapsed / 1000) * waves.speed) % 1000
      const [x, y] = [centre.x * TILES, centre.y * TILES]
      const wanted = pickTiles(mapMatrix, x, y)
      // A few per frame, as sending a tile to the GPU takes a moment.
      for (let i = 0; i < UPLOADS_PER_FRAME; i++) {
        const next = loader.takeReady()
        if (!next) break
        loaded.set(next[0], next[1] && upload(next[1]))
        if (next[1]) addLamps(next[0], next[1].lamps)
        repaint()
      }
      loader.request(wanted.filter(({ key }) => !loaded.has(key)))

      if (!patterns) return

      gl.useProgram(program)
      setLight(light, lamps, { ...CITY, width: MERCATOR_PER_METRE, height: MERCATOR_PER_METRE })
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, patterns)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.STENCIL_TEST)
      gl.disable(gl.CULL_FACE)
      gl.enable(gl.BLEND)
      gl.blendEquation(gl.FUNC_ADD)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.uniform3fv(uniforms.colours, colours, 0, SURFACE_COUNT * 2 * 3)
      gl.uniform2f(uniforms.centre, (x - ORIGIN.x) * TILE_METRES, (y - ORIGIN.y) * TILE_METRES)
      gl.uniform1f(uniforms.time, time)
      // Waves go where the wind blows to. An angle of 0 is east here, and a quarter turn is south.
      gl.uniform3f(uniforms.waves, waves.height, waves.size, ((waves.wind + 90) * Math.PI) / 180)

      // CSS pixels per metre at depth 1
      const pixelScale =
        (Math.hypot(mapMatrix[0], mapMatrix[4]) * MERCATOR_PER_METRE * gl.drawingBufferWidth) / 2 / devicePixelRatio
      const step = prefersReducedMotion() ? 1 : elapsed / APPEAR_MS
      let showsWaves = false
      for (const { key, matrix, depth, ...place } of wanted) {
        const tile = loaded.get(key)
        if (!tile) continue
        tile.lastUsed = frame
        if (tile.shown < 1) {
          tile.shown = Math.min(1, tile.shown + step)
          repaint()
        }
        // Depth is 0 or less when the tile reaches behind the camera, so it is near.
        if (tile.hasWater && (depth <= 0 || pixelScale / depth > WAVES_ABOVE / waves.size)) showsWaves = true
        const originX = (place.x - ORIGIN.x) * TILE_METRES
        const originY = (place.y - ORIGIN.y) * TILE_METRES
        const eye = eyePosition(matrix)
        const metres = TILE_METRES / TILE_STEPS
        gl.uniformMatrix4fv(uniforms.matrix, false, new Float32Array(matrix))
        gl.uniform2f(uniforms.origin, originX, originY)
        gl.uniform3f(uniforms.eye, originX + eye[0] * metres, originY + eye[1] * metres, eye[2])
        gl.uniform1f(uniforms.opacity, opacity * tile.shown)
        gl.bindVertexArray(tile.vertexArray)
        if (depth > 0 && pixelScale / depth < NO_LINES_BELOW) {
          const start = tile.fullCount * Uint32Array.BYTES_PER_ELEMENT
          gl.drawElements(gl.TRIANGLES, tile.plainCount, gl.UNSIGNED_INT, start)
        } else {
          gl.drawElements(gl.TRIANGLES, tile.fullCount, gl.UNSIGNED_INT, 0)
        }
      }
      gl.bindVertexArray(null)
      // Keeps the water flowing only where its waves can be seen: any other idle map costs nothing.
      const isFlowing = waves.height > 0 && waves.speed > 0 && !prefersReducedMotion()
      if (showsWaves && isFlowing) nextWave = setTimeout(repaint, WAVE_FRAME_MS)
      dropOldTiles()
    },

    dispose() {
      clearTimeout(nextWave)
      loader.dispose()
      for (const [key, tile] of loaded) {
        free(tile)
        lamps.remove(key)
      }
      gl.deleteTexture(patterns ?? null)
      gl.deleteProgram(program)
    },
  }
}
