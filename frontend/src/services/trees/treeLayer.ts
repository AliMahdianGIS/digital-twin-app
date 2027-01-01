import type { CustomLayerInterface, Map } from 'maplibre-gl'
import seasons, { type Season } from '../../data/seasons'
import type TreeData from '../../entities/TreeData'
import type { Lighting } from '../daylight'
import type { StreetLamps } from '../light/streetLamps'
import { prefersReducedMotion, SEASON_CHANGE_MS } from '../motion'
import { mixLooks } from './treeLook'
import { createTreeRenderer, type TreeRenderer } from './treeRenderer'

// Map layer with the trees from Amsterdam's register.

const MIN_ZOOM = 13.5
const APPEAR_MS = 1600 // from the first tree sprouting to the last one full-grown
const MAX_FRAME_MS = 50 // a slow frame pauses the animation instead of skipping part of it

export type TreeLayer = CustomLayerInterface & {
  enabled: boolean
  season: Season
  setTrees: (trees: TreeData) => void
}

export function createTreeLayer(
  enabled: boolean, season: Season, lighting: Lighting, lamps: StreetLamps,
): TreeLayer {
  let map: Map
  let gl: WebGL2RenderingContext | undefined // only while the layer is on the map
  let trees: TreeData | undefined
  let renderer: TreeRenderer | undefined
  let appear = 0 // 0 = all trees hidden, 1 = all full-grown
  let shownSeason = season
  let looks = seasons[season].trees
  let oldLooks = looks // what the trees change from
  let seasonChange = 1 // 0 = old looks, 1 = looks of shownSeason
  let lastFrame: number | undefined // only while something is moving

  // The trees may arrive before or after the layer is added; draw once both are there.
  function startDrawing() {
    if (!gl || !trees || renderer) return
    renderer = createTreeRenderer(gl, trees, lamps)
    map.triggerRepaint()
  }

  /** Moves the animations one frame towards their targets, and asks for the next frame. */
  function animate(target: 0 | 1, season: Season) {
    if (season !== shownSeason) {
      shownSeason = season
      oldLooks = looks // halfway a change, continue from there
      seasonChange = 0
    }
    if (appear === target && seasonChange === 1) return

    const now = performance.now()
    const elapsed = prefersReducedMotion()
      ? Infinity
      : Math.min(now - (lastFrame ?? now), MAX_FRAME_MS)
    const step = elapsed / APPEAR_MS
    appear = target ? Math.min(1, appear + step) : Math.max(0, appear - step)
    seasonChange = Math.min(1, seasonChange + elapsed / SEASON_CHANGE_MS)
    looks = mixLooks(oldLooks, seasons[season].trees, seasonChange)

    const done = appear === target && seasonChange === 1
    lastFrame = done ? undefined : now
    if (!done) map.triggerRepaint()
  }

  return {
    id: 'trees',
    type: 'custom',
    renderingMode: '3d',
    enabled,
    season,

    setTrees(data) {
      trees = data
      startDrawing()
    },

    onAdd(owner, context) {
      map = owner
      gl = context as WebGL2RenderingContext
      // Grow in again. Not reset in onRemove: MapLibre skips that when the style is switched.
      appear = 0
      lastFrame = undefined
      startDrawing()
    },

    onRemove() {
      renderer?.dispose()
      renderer = undefined
      gl = undefined
    },

    render(_gl, { defaultProjectionData }) {
      const zoom = map.getZoom()
      if (!renderer || zoom < MIN_ZOOM) return
      animate(this.enabled ? 1 : 0, this.season)
      if (appear === 0) return
      renderer.draw({
        mapMatrix: defaultProjectionData.mainMatrix,
        latitude: map.getCenter().lat,
        grow: growAt(zoom),
        appear,
        looks,
        light: lighting.light,
      })
    },
  }
}

/** Trees grow in over half a zoom level instead of popping up. */
function growAt(zoom: number) {
  return Math.min(1, 0.2 + (zoom - MIN_ZOOM) * 1.6)
}
