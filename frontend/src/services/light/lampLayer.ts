import { type CustomLayerInterface, type Map, MercatorCoordinate } from 'maplibre-gl'
import type { Lighting } from '../daylight'
import { createLampRenderer, type LampRenderer } from './lampRenderer'
import type { StreetLamps } from './streetLamps'

// Map layer with the lamp posts and the glow around their bulbs. Before anything else is drawn, it
// also updates the lamp map for the other layers.

export function createLampLayer(lighting: Lighting, lamps: StreetLamps): CustomLayerInterface {
  let map: Map
  let renderer: LampRenderer | undefined

  return {
    id: 'lamps',
    type: 'custom',
    renderingMode: '3d',

    onAdd(owner, gl) {
      map = owner
      // MapLibre skips onRemove when the style is switched; then the renderer is still there.
      renderer ??= createLampRenderer(gl as WebGL2RenderingContext, lamps)
    },

    onRemove() {
      renderer?.dispose()
      renderer = undefined
    },

    prerender() {
      renderer?.update()
      if (lighting.light.lamps > 0) renderer?.updateMap(MercatorCoordinate.fromLngLat(map.getCenter()))
    },

    render(_gl, { defaultProjectionData }) {
      if (lamps.opacity > 0) renderer?.draw(defaultProjectionData.mainMatrix, lighting.light)
    },
  }
}
