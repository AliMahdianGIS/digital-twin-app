import { useEffect, useRef } from 'react'
import { Map, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre 6 looks for its worker next to its own file, which breaks once Vite bundles it.
// Hand Vite the worker file so it is served in dev and copied into the build.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

setWorkerUrl(workerUrl)

// Created once; React never re-renders the map itself.
export default function MapView() {
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const map = new Map({
      container: container.current!,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [4.9, 52.372], // Amsterdam (Dam Square)
      zoom: 15,
      pitch: 60,
      bearing: -20,
      maxBounds: [
        [4.72, 52.27],
        [5.08, 52.44],
      ],
    })
    map.addControl(new NavigationControl({ visualizePitch: true }))
    return () => map.remove()
  }, [])

  return <div ref={container} className="map" />
}
