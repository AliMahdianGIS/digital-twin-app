import { useEffect, useRef, useState } from 'react'
import { Map, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre 6 looks for its worker next to its own file, which breaks once Vite bundles it.
// Hand Vite the worker file so it is served in dev and copied into the build.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

setWorkerUrl(workerUrl)

type Mode = 'realistic' | 'simple'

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
      attribution: '© <a href="https://www.pdok.nl/">PDOK</a> Luchtfoto',
    },
  },
  layers: [{ id: 'aerial', type: 'raster', source: 'aerial' }],
}

const styles: Record<Mode, StyleSpecification | string> = {
  realistic: realisticStyle,
  simple: 'https://tiles.openfreemap.org/styles/positron',
}

// Created once; React never re-renders the map itself.
export default function MapView() {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<Map | null>(null)
  const [mode, setMode] = useState<Mode>('realistic')

  useEffect(() => {
    map.current = new Map({
      container: container.current!,
      style: styles.realistic,
      center: [4.9, 52.372], // Amsterdam (Dam Square)
      zoom: 15,
      pitch: 60,
      bearing: -20,
      maxBounds: [
        [4.72, 52.27],
        [5.08, 52.44],
      ],
    })
    return () => map.current?.remove()
  }, [])

  function choose(next: Mode) {
    if (next === mode) return
    setMode(next)
    map.current?.setStyle(styles[next])
  }

  return (
    <>
      <div ref={container} className="map" />
      <div className="mode-toggle" role="group" aria-label="Map style">
        {(['realistic', 'simple'] as const).map((m) => (
          <button key={m} aria-pressed={mode === m} onClick={() => choose(m)}>
            {m === 'realistic' ? 'Realistic' : 'Simple'}
          </button>
        ))}
      </div>
    </>
  )
}
