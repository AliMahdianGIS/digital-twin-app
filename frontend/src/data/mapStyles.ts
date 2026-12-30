import type { StyleSpecification } from 'maplibre-gl'

export type MapMode = 'realistic' | 'simple'

// PDOK aerial photo of the Netherlands: free, no key.
const realisticStyle: StyleSpecification = {
  version: 8,
  sources: {
    aerial: {
      type: 'raster',
      tiles: [
        'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '© <a href="https://www.pdok.nl/">PDOK</a> Luchtfoto | Trees: <a href="https://data.amsterdam.nl/">Gemeente Amsterdam</a>',
    },
  },
  layers: [{ id: 'aerial', type: 'raster', source: 'aerial' }],
}

const mapStyles: Record<MapMode, StyleSpecification | string> = {
  realistic: realisticStyle,
  simple: 'https://tiles.openfreemap.org/styles/positron',
}

export default mapStyles
