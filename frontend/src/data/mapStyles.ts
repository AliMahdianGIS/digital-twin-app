import type { SkySpecification, StyleSpecification } from 'maplibre-gl'
import { prefersReducedMotion, SEASON_CHANGE_MS } from '../services/motion'

export type MapMode = 'realistic' | 'simple'

/** PDOK aerial photo of the Netherlands: free, no key. Used for the ground and the colours of roofs. */
export const AERIAL_TILES =
  'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg'

/** Seen above the horizon when the map is tilted far; both styles use it. */
export const sky: SkySpecification = {
  'sky-color': '#8fb9dc',
  'horizon-color': '#dfe8ee',
  'fog-color': '#dfe8ee',
  'sky-horizon-blend': 0.6,
  'horizon-fog-blend': 0.5,
  'fog-ground-blend': 0.7,
  'atmosphere-blend': 0, // only for a globe
}

const realisticStyle: StyleSpecification = {
  version: 8,
  // How long the photo takes to change with the season.
  transition: { duration: prefersReducedMotion() ? 0 : SEASON_CHANGE_MS, delay: 0 },
  sources: {
    aerial: {
      type: 'raster',
      tiles: [AERIAL_TILES],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '© <a href="https://www.pdok.nl/">PDOK</a> Luchtfoto | Streets: BGT (PDOK) | Buildings: <a href="https://docs.3dbag.nl/en/copyright">© 3DBAG by tudelft3d and 3DGI</a> | Trees: <a href="https://data.amsterdam.nl/">Gemeente Amsterdam</a>',
    },
  },
  layers: [{ id: 'aerial', type: 'raster', source: 'aerial' }],
}

const mapStyles: Record<MapMode, StyleSpecification | string> = {
  realistic: realisticStyle,
  simple: 'https://tiles.openfreemap.org/styles/positron',
}

export default mapStyles
