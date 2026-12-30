import type { CustomLayerInterface, Map } from 'maplibre-gl'
import type TreeData from '../../entities/TreeData'
import { createTreeRenderer, type TreeRenderer } from './treeRenderer'

// Map layer with the trees from Amsterdam's register.

const MIN_ZOOM = 13.5
const APPEAR_MS = 1600 // from the first tree sprouting to the last one full-grown
const MAX_FRAME_MS = 50 // a slow frame pauses the animation instead of skipping part of it

export type TreeLayer = CustomLayerInterface & {
  enabled: boolean
  setTrees: (trees: TreeData) => void
}

export function createTreeLayer(enabled: boolean): TreeLayer {
  let map: Map
  let gl: WebGL2RenderingContext | undefined // only while the layer is on the map
  let trees: TreeData | undefined
  let renderer: TreeRenderer | undefined
  let appear = 0 // 0 = all trees hidden, 1 = all full-grown
  let lastFrame: number | undefined // only while the trees are appearing or disappearing

  // The trees may arrive before or after the layer is added; draw once both are there.
  function startDrawing() {
    if (!gl || !trees || renderer) return
    renderer = createTreeRenderer(gl, trees)
    map.triggerRepaint()
  }

  /** Moves the animation one frame towards shown or hidden, and asks for the next frame. */
  function animate(target: 0 | 1) {
    if (appear === target) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      appear = target
      return
    }
    const now = performance.now()
    const step = Math.min(now - (lastFrame ?? now), MAX_FRAME_MS) / APPEAR_MS
    appear = target ? Math.min(1, appear + step) : Math.max(0, appear - step)
    lastFrame = appear === target ? undefined : now
    map.triggerRepaint()
  }

  return {
    id: 'trees',
    type: 'custom',
    renderingMode: '3d',
    enabled,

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
      animate(this.enabled ? 1 : 0)
      if (appear === 0) return
      renderer.draw({
        mapMatrix: defaultProjectionData.mainMatrix,
        latitude: map.getCenter().lat,
        grow: growAt(zoom),
        appear,
      })
    },
  }
}

/** Trees grow in over half a zoom level instead of popping up. */
function growAt(zoom: number) {
  return Math.min(1, 0.2 + (zoom - MIN_ZOOM) * 1.6)
}
