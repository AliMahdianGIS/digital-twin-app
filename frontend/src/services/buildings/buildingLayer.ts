import { type CustomLayerInterface, type Map, MercatorCoordinate } from 'maplibre-gl'
import seasons, { type GroundLook, type Season } from '../../data/seasons'
import type { Lighting } from '../daylight'
import type { StreetLamps } from '../light/streetLamps'
import { prefersReducedMotion, SEASON_CHANGE_MS } from '../motion'
import { type BuildingRenderer, createBuildingRenderer } from './buildingRenderer'

// Map layer with the buildings of 3DBAG, with roofs coloured after the aerial photo.

const MIN_ZOOM = 14
const MAX_FRAME_MS = 50 // a slow frame pauses the animation instead of skipping part of it

export type BuildingLayer = CustomLayerInterface & {
  enabled: boolean
  season: Season
}

export function createBuildingLayer(
  enabled: boolean, season: Season, lighting: Lighting, lamps: StreetLamps,
): BuildingLayer {
  let map: Map
  let renderer: BuildingRenderer | undefined
  let lastFrame = 0
  let shownSeason = season
  let ground = seasons[season].ground
  let oldGround = ground // what the roofs change from
  let seasonChange = 1 // 0 = old look, 1 = look of shownSeason

  /** Moves the tint of the roofs along with that of the ground. */
  function changeSeason(season: Season, elapsed: number) {
    if (season !== shownSeason) {
      shownSeason = season
      oldGround = ground
      seasonChange = 0
    }
    if (seasonChange === 1) return
    const step = prefersReducedMotion() ? 1 : elapsed / SEASON_CHANGE_MS
    seasonChange = Math.min(1, seasonChange + step)
    ground = mixGround(oldGround, seasons[season].ground, seasonChange)
    map.triggerRepaint()
  }

  return {
    id: 'buildings',
    type: 'custom',
    renderingMode: '3d',
    enabled,
    season,

    onAdd(owner, gl) {
      map = owner
      // MapLibre skips onRemove when the style is switched; then the renderer is still there.
      renderer ??= createBuildingRenderer(gl as WebGL2RenderingContext, lamps, () => owner.triggerRepaint())
    },

    onRemove() {
      renderer?.dispose()
      renderer = undefined
    },

    render(_gl, { defaultProjectionData }) {
      const zoom = map.getZoom()
      if (!renderer || zoom < MIN_ZOOM) return
      const now = performance.now()
      const elapsed = Math.min(now - lastFrame, MAX_FRAME_MS)
      lastFrame = now
      changeSeason(this.season, elapsed)
      const centre = map.getCenter()
      renderer.draw({
        mapMatrix: defaultProjectionData.mainMatrix,
        centre: MercatorCoordinate.fromLngLat(centre),
        latitude: centre.lat,
        zoom,
        enabled: this.enabled,
        grow: Math.min(1, 0.1 + (zoom - MIN_ZOOM) * 2), // over half a zoom level
        elapsed,
        ground,
        light: lighting.light,
      })
    },
  }
}

function mixGround(from: GroundLook, to: GroundLook, t: number) {
  const mix = (property: keyof GroundLook) => from[property] + (to[property] - from[property]) * t
  return {
    'raster-saturation': mix('raster-saturation'),
    'raster-hue-rotate': mix('raster-hue-rotate'),
    'raster-brightness-max': mix('raster-brightness-max'),
  }
}
