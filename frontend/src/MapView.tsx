import { useEffect, useRef, useState } from 'react'
import { Map, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre 6 looks for its worker next to its own file, which breaks once Vite bundles it.
// Hand Vite the worker file so it is served in dev and copied into the build.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { createTreeLayer, type TreeLayer } from './trees/treeLayer'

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
      attribution:
        '© <a href="https://www.pdok.nl/">PDOK</a> Luchtfoto | Trees: <a href="https://data.amsterdam.nl/">Gemeente Amsterdam</a>',
    },
  },
  layers: [{ id: 'aerial', type: 'raster', source: 'aerial' }],
}

const styles: Record<Mode, StyleSpecification | string> = {
  realistic: realisticStyle,
  simple: 'https://tiles.openfreemap.org/styles/positron',
}

const panel = 'flex rounded-lg bg-white/90 p-[3px] shadow-[0_1px_4px_rgb(0_0_0/0.25)]'
const button =
  'cursor-pointer rounded-md px-3 py-[7px] text-[#333] aria-pressed:bg-[#222] aria-pressed:text-white'

const TREES_KEY = 'trees' // localStorage: 'off' hides the trees

// Created once; React never re-renders the map itself.
export default function MapView() {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<Map | null>(null)
  const treeLayer = useRef<TreeLayer | null>(null)
  const [mode, setMode] = useState<Mode>('realistic')
  const [trees, setTrees] = useState(() => localStorage.getItem(TREES_KEY) !== 'off')

  useEffect(() => {
    const m = new Map({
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
    const layer = createTreeLayer(localStorage.getItem(TREES_KEY) !== 'off')
    // Switching style removes custom layers, so add the trees after every style load.
    // They belong to the realistic view only, recognised by its aerial photo.
    m.on('style.load', () => {
      if (m.getSource('aerial')) m.addLayer(layer)
    })
    map.current = m
    treeLayer.current = layer
    return () => m.remove()
  }, [])

  function choose(next: Mode) {
    if (next === mode) return
    setMode(next)
    // Without diff: false, MapLibre may patch the old style and never fire style.load.
    map.current?.setStyle(styles[next], { diff: false })
  }

  function toggleTrees() {
    const next = !trees
    setTrees(next)
    localStorage.setItem(TREES_KEY, next ? 'on' : 'off')
    if (treeLayer.current) treeLayer.current.enabled = next
    map.current?.triggerRepaint()
  }

  return (
    <>
      {/* Size with width/height: maplibre-gl.css sets the container to position: relative,
          which would cancel absolute + inset-0 and leave the map 0 px tall. */}
      <div ref={container} className="h-full w-full" />
      <div className="absolute top-3 right-3 flex gap-2 font-sans text-[13px] leading-none">
        {mode === 'realistic' && (
          <div className={panel}>
            <button className={button} aria-pressed={trees} onClick={toggleTrees}>
              Trees
            </button>
          </div>
        )}
        <div className={panel} role="group" aria-label="Map style">
          {(['realistic', 'simple'] as const).map((m) => (
            <button key={m} className={button} aria-pressed={mode === m} onClick={() => choose(m)}>
              {m === 'realistic' ? 'Realistic' : 'Simple'}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
