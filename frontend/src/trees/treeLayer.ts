import type { CustomLayerInterface, Map } from 'maplibre-gl'
import { loadTrees } from './treeData'
import { createTreeRenderer, type TreeRenderer } from './treeRenderer'

// Map layer with the trees from Amsterdam's register.

const MIN_ZOOM = 13.5

export type TreeLayer = CustomLayerInterface & { enabled: boolean }

export function createTreeLayer(enabled: boolean): TreeLayer {
  let map: Map
  let added = false
  let renderer: TreeRenderer | undefined // undefined until the data is in, and after removal

  async function showTrees(gl: WebGL2RenderingContext) {
    const data = await loadTrees()
    // While loading, the layer may have been removed, or removed and added again.
    if (!added || renderer) return
    renderer = createTreeRenderer(gl, data)
    map.triggerRepaint()
  }

  return {
    id: 'trees',
    type: 'custom',
    renderingMode: '3d',
    enabled,

    onAdd(owner, gl) {
      map = owner
      added = true
      showTrees(gl).catch((error) => console.error('Trees could not be shown:', error))
    },

    onRemove() {
      added = false
      renderer?.dispose()
      renderer = undefined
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
