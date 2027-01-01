import type { SkySpecification, StyleSpecification } from 'maplibre-gl'
import type { DayLight } from './daylight'
import type { Colour } from './seasons'
import { prefersReducedMotion, SEASON_CHANGE_MS } from '../services/motion'

export type MapMode = 'realistic' | 'simple'

/** PDOK aerial photo of the Netherlands: free, no key. Used for the ground and the colours of roofs. */
export const AERIAL_TILES =
  'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg'

const css = (colour: Colour) => `rgb(${colour.map((c) => Math.round(c * 255)).join(',')})`

/** Seen above the horizon when the map is tilted far; both styles use it. */
export const skyOf = ({ sky, horizon }: DayLight): SkySpecification => ({
  'sky-color': css(sky),
  'horizon-color': css(horizon),
  'fog-color': css(horizon),
  'sky-horizon-blend': 0.6,
  'horizon-fog-blend': 0.5,
  'fog-ground-blend': 0.7,
  'atmosphere-blend': 0, // only for a globe
})

export const HAZE_LAYER = 'haze'

const realisticStyle: StyleSpecification = {
  version: 8,
  // How long the photo takes to change with the season, and the sky with the time of day.
  transition: { duration: prefersReducedMotion() ? 0 : SEASON_CHANGE_MS, delay: 0 },
  sources: {
    aerial: {
      type: 'raster',
      tiles: [AERIAL_TILES],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '© <a href="https://www.pdok.nl/">PDOK</a> Luchtfoto | Streets: BGT (PDOK) | Buildings: <a href="https://docs.3dbag.nl/en/copyright">© 3DBAG by tudelft3d and 3DGI</a> | Trees: <a href="https://data.amsterdam.nl/">Gemeente Amsterdam</a> | Weather: <a href="https://open-meteo.com/">Open-Meteo</a>',
    },
  },
  layers: [
    // Shows while the photo loads. Without it the page would shine through, which stays white at night.
    { id: 'background', type: 'background', paint: { 'background-color': '#fff' } },
    { id: 'aerial', type: 'raster', source: 'aerial' },
    // Invisible. MapLibre draws its haze at the horizon after the last layer of this kind, and the
    // layer that darkens the photo goes below it, or the haze would be darkened as well.
    { id: HAZE_LAYER, type: 'background', paint: { 'background-opacity': 0 } },
  ],
}

const mapStyles: Record<MapMode, StyleSpecification | string> = {
  realistic: realisticStyle,
  simple: 'https://tiles.openfreemap.org/styles/positron',
}

export default mapStyles
