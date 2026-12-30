import type { CustomLayerInterface, Map } from 'maplibre-gl'
import type TreeData from '../../entities/TreeData'
import { createTreeRenderer, type TreeRenderer } from './treeRenderer'

// Map layer with the trees from Amsterdam's register.

const MIN_ZOOM = 13.5

export type TreeLayer = CustomLayerInterface & {
  enabled: boolean
  setTrees: (trees: TreeData) => void
}

export function createTreeLayer(enabled: boolean): TreeLayer {
  let map: Map
  let gl: WebGL2RenderingContext | undefined // only while the layer is on the map
  let trees: TreeData | undefined
  let renderer: TreeRenderer | undefined

  // The trees may arrive before or after the layer is added; draw once both are there.
  function startDrawing() {
    if (!gl || !trees || renderer) return
    renderer = createTreeRenderer(gl, trees)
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
      startDrawing()
    },

    onRemove() {
      renderer?.dispose()
      renderer = undefined
      gl = undefined
    },

    render(_gl, { defaultProjectionData }) {
      const zoom = map.getZoom()
      if (!this.enabled || !renderer || zoom < MIN_ZOOM) return
      renderer.draw({
        mapMatrix: defaultProjectionData.mainMatrix,
        latitude: map.getCenter().lat,
        grow: growAt(zoom),
      })
    },
  }
}

/** Trees grow in over half a zoom level instead of popping up. */
function growAt(zoom: number) {
  return Math.min(1, 0.2 + (zoom - MIN_ZOOM) * 1.6)
}
