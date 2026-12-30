import { useEffect, useRef } from 'react'
import { Map, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre 6 looks for its worker next to its own file, which breaks once Vite bundles it.
// Hand Vite the worker file so it is served in dev and copied into the build.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import mapStyles from '../data/mapStyles'
import useTrees from '../hooks/useTrees'
import { createTreeLayer, type TreeLayer } from '../services/trees/treeLayer'
import useMapStore from '../store'

setWorkerUrl(workerUrl)

/** The map is created once and follows the store by itself; React never re-renders it. */
const MapView = () => {
  const container = useRef<HTMLDivElement>(null)
  const treeLayer = useRef<TreeLayer | null>(null)
  const { data: trees, error } = useTrees()

  useEffect(() => {
    const { mode, treesVisible } = useMapStore.getState()
    const map = new Map({
      container: container.current!,
      style: mapStyles[mode],
      center: [4.9, 52.372], // Amsterdam (Dam Square)
      zoom: 15,
      pitch: 60,
      bearing: -20,
      maxBounds: [
        [4.72, 52.27],
        [5.08, 52.44],
      ],
    })
    const layer = createTreeLayer(treesVisible)
    treeLayer.current = layer
    // Switching style removes custom layers, so add the trees after every style load.
    // They belong to the realistic view only, recognised by its aerial photo.
    map.on('style.load', () => {
      if (map.getSource('aerial')) map.addLayer(layer)
    })
    const unsubscribe = useMapStore.subscribe((state, previous) => {
      if (state.mode !== previous.mode) {
        // Without diff: false, MapLibre may patch the old style and never fire style.load.
        map.setStyle(mapStyles[state.mode], { diff: false })
      }
      layer.enabled = state.treesVisible
      map.triggerRepaint()
    })
    return () => {
      unsubscribe()
      map.remove()
    }
  }, [])

  // Runs after the effect above, so the layer exists.
  useEffect(() => {
    if (trees) treeLayer.current?.setTrees(trees)
  }, [trees])

  useEffect(() => {
    if (error) console.error('Trees could not be shown:', error)
  }, [error])

  // Size with width/height: maplibre-gl.css sets the container to position: relative,
  // which would cancel absolute + inset-0 and leave the map 0 px tall.
  return <div ref={container} className="h-full w-full" />
}

export default MapView
