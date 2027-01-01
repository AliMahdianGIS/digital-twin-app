import { useEffect, useRef } from 'react'
import { Map, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre 6 looks for its worker next to its own file, which breaks once Vite bundles it.
// Hand Vite the worker file so it is served in dev and copied into the build.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import mapBounds from '../data/mapBounds'
import mapStyles, { sky } from '../data/mapStyles'
import seasons, { type GroundLook } from '../data/seasons'
import useTrees from '../hooks/useTrees'
import { createBuildingLayer } from '../services/buildings/buildingLayer'
import { createGroundLayer } from '../services/ground/groundLayer'
import { resolveSeason } from '../services/season'
import { createTreeLayer, type TreeLayer } from '../services/trees/treeLayer'
import useMapStore from '../store'

setWorkerUrl(workerUrl)

/** Tints the aerial photo; the simple map has no photo and stays as it is. */
function setGroundLook(map: Map, look: GroundLook) {
  if (!map.getLayer('aerial')) return
  for (const [property, value] of Object.entries(look)) {
    map.setPaintProperty('aerial', property as keyof GroundLook, value)
  }
}

/** The map is created once and follows the store by itself; React never re-renders it. */
const MapView = () => {
  const container = useRef<HTMLDivElement>(null)
  const treeLayer = useRef<TreeLayer | null>(null)
  const { data: trees, error } = useTrees()

  useEffect(() => {
    const { mode, groundVisible, buildingsVisible, treesVisible, season, waves } = useMapStore.getState()
    const map = new Map({
      container: container.current!,
      style: mapStyles[mode],
      center: [4.9, 52.372], // Amsterdam (Dam Square)
      zoom: 15,
      pitch: 60,
      maxPitch: 80, // the horizon comes into view from about 72; MapLibre stops at 60 by default
      canvasContextAttributes: { antialias: true }, // smooth edges on the leaves
      bearing: -20,
      maxBounds: mapBounds,
    })
    const ground = createGroundLayer(groundVisible, resolveSeason(season), waves)
    const buildings = createBuildingLayer(buildingsVisible, resolveSeason(season))
    const layer = createTreeLayer(treesVisible, resolveSeason(season))
    treeLayer.current = layer
    // Switching style removes custom layers, so add them after every style load.
    // They belong to the realistic view only, recognised by its aerial photo.
    map.on('style.load', () => {
      map.setSky(sky) // here because the simple style comes from a URL
      if (!map.getSource('aerial')) return
      setGroundLook(map, seasons[layer.season].ground)
      // The ground goes under everything. Buildings before trees: the soft edges of leaves blend with what is already drawn.
      map.addLayer(ground)
      map.addLayer(buildings)
      map.addLayer(layer)
    })
    const unsubscribe = useMapStore.subscribe((state, previous) => {
      if (state.mode !== previous.mode) {
        // Without diff: false, MapLibre may patch the old style and never fire style.load.
        map.setStyle(mapStyles[state.mode], { diff: false })
      }
      ground.enabled = state.groundVisible
      ground.waves = state.waves
      buildings.enabled = state.buildingsVisible
      layer.enabled = state.treesVisible
      if (state.season !== previous.season) {
        layer.season = resolveSeason(state.season)
        buildings.season = layer.season
        ground.season = layer.season
        setGroundLook(map, seasons[layer.season].ground)
      }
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
