import { useEffect, useRef } from 'react'
import { Map, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre 6 looks for its worker next to its own file, which breaks once Vite bundles it.
// Hand Vite the worker file so it is served in dev and copied into the build.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import mapBounds from '../data/mapBounds'
import dayTimes from '../data/daylight'
import mapStyles, { HAZE_LAYER, skyOf } from '../data/mapStyles'
import seasons, { type GroundLook } from '../data/seasons'
import useLiveWeather from '../hooks/useLiveWeather'
import useTrees from '../hooks/useTrees'
import { NO_WEATHER } from '../data/weather'
import { createBuildingLayer } from '../services/buildings/buildingLayer'
import { createLighting, resolveLight } from '../services/daylight'
import { createGroundLayer } from '../services/ground/groundLayer'
import { createLampLayer } from '../services/light/lampLayer'
import { createSkyLayer } from '../services/light/skyLayer'
import { createStreetLamps } from '../services/light/streetLamps'
import { createPrecipitation } from '../services/precipitation'
import { resolveSeason } from '../services/season'
import { createTreeLayer, type TreeLayer } from '../services/trees/treeLayer'
import { type LiveWeather, resolveWeather } from '../services/weather'
import useMapStore from '../store'

setWorkerUrl(workerUrl)

const LIVE_LIGHT_MS = 60_000 // how often the light follows the sun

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
  const liveWeather = useRef<LiveWeather | undefined>(undefined)
  const updateWeather = useRef<(() => void) | null>(null)
  const { data: trees, error } = useTrees()
  const { data: weatherNow, error: weatherError } = useLiveWeather()

  useEffect(() => {
    const { mode, groundVisible, buildingsVisible, treesVisible, season, dayTime, waves } = useMapStore.getState()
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
    function currentWeather() {
      const { mode, weather } = useMapStore.getState()
      return mode === 'realistic' ? resolveWeather(weather, liveWeather.current) : NO_WEATHER
    }
    const lighting = createLighting(resolveLight(dayTime, currentWeather()))
    const precipitation = createPrecipitation(map, lighting)
    precipitation.change(currentWeather())
    const lamps = createStreetLamps()
    const skyLayer = createSkyLayer(lighting)
    const lampLayer = createLampLayer(lighting, lamps)
    const ground = createGroundLayer(groundVisible, resolveSeason(season), waves, lighting, lamps)
    const buildings = createBuildingLayer(buildingsVisible, resolveSeason(season), lighting, lamps)
    const layer = createTreeLayer(treesVisible, resolveSeason(season), lighting, lamps)
    treeLayer.current = layer
    // Switching style removes custom layers, so add them after every style load.
    // They belong to the realistic view only, recognised by its aerial photo.
    map.on('style.load', () => {
      // Set here because the simple style comes from a URL; on that map it is always day.
      const isRealistic = Boolean(map.getSource('aerial'))
      map.setSky(skyOf(isRealistic ? resolveLight(useMapStore.getState().dayTime, currentWeather()) : dayTimes.day.light))
      if (!isRealistic) return
      setGroundLook(map, seasons[layer.season].ground)
      // The ground goes under everything else. Buildings before trees: the soft edges of leaves blend with what is already drawn.
      map.addLayer(skyLayer, HAZE_LAYER) // darkens the photo only, as the others work out their own light
      map.addLayer(ground)
      map.addLayer(buildings)
      map.addLayer(layer)
      map.addLayer(lampLayer) // last, because its glow adds to what is behind
    })
    function updateLight() {
      const light = resolveLight(useMapStore.getState().dayTime, currentWeather())
      lighting.change(light)
      if (map.getLayer(skyLayer.id)) map.setSky(skyOf(light))
      map.triggerRepaint()
    }
    updateWeather.current = () => {
      precipitation.change(currentWeather())
      updateLight()
    }
    const liveLight = setInterval(() => {
      if (useMapStore.getState().dayTime === 'live') updateLight()
    }, LIVE_LIGHT_MS)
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
      if (state.dayTime !== previous.dayTime) updateLight()
      if (state.weather !== previous.weather || state.mode !== previous.mode) updateWeather.current?.()
      map.triggerRepaint()
    })
    return () => {
      clearInterval(liveLight)
      unsubscribe()
      updateWeather.current = null
      precipitation.remove()
      map.remove()
    }
  }, [])

  // Runs after the effect above, so the layer exists.
  useEffect(() => {
    if (trees) treeLayer.current?.setTrees(trees)
  }, [trees])

  useEffect(() => {
    liveWeather.current = weatherNow
    updateWeather.current?.()
  }, [weatherNow])

  useEffect(() => {
    if (weatherError) console.error('Live weather could not be loaded:', weatherError)
  }, [weatherError])

  useEffect(() => {
    if (error) console.error('Trees could not be shown:', error)
  }, [error])

  // Size with width/height: maplibre-gl.css sets the container to position: relative,
  // which would cancel absolute + inset-0 and leave the map 0 px tall.
  return <div ref={container} className="h-full w-full" />
}

export default MapView
