import { type CustomLayerInterface, type Map, MercatorCoordinate } from 'maplibre-gl'
import type { Season } from '../../data/seasons'
import surfaces, { seasonSurfaces, type SurfaceName } from '../../data/surfaces'
import type { Waves } from '../../data/waves'
import type { Lighting } from '../daylight'
import type { StreetLamps } from '../light/streetLamps'
import { prefersReducedMotion, SEASON_CHANGE_MS } from '../motion'
import { createGroundRenderer, type GroundRenderer } from './groundRenderer'

// Map layer with streets, parks and water from the BGT, painted over the aerial photo.

const MIN_ZOOM = 14.4
const FULL_ZOOM = 14.9 // fades in up to here
const FADE_MS = 500 // when switched on or off
const MAX_FRAME_MS = 50 // a slow frame pauses the animation instead of skipping part of it

export type GroundLayer = CustomLayerInterface & {
  enabled: boolean
  season: Season
  waves: Waves
}

export function createGroundLayer(
  enabled: boolean, season: Season, waves: Waves, lighting: Lighting, lamps: StreetLamps,
): GroundLayer {
  let map: Map
  let renderer: GroundRenderer | undefined
  let lastFrame = 0
  let shown = enabled ? 1 : 0
  let shownSeason = season
  let colours = coloursOf(season)
  let oldColours = colours // what the ground changes from
  let seasonChange = 1 // 0 = old colours, 1 = colours of shownSeason

  /** Moves the animations one frame towards their targets, and asks for the next frame. */
  function animate(enabled: boolean, season: Season, elapsed: number) {
    if (season !== shownSeason) {
      shownSeason = season
      oldColours = colours // halfway a change, continue from there
      seasonChange = 0
    }
    const target = enabled ? 1 : 0
    if (shown === target && seasonChange === 1) return
    const time = prefersReducedMotion() ? Infinity : elapsed
    shown = target ? Math.min(1, shown + time / FADE_MS) : Math.max(0, shown - time / FADE_MS)
    if (seasonChange < 1) {
      seasonChange = Math.min(1, seasonChange + time / SEASON_CHANGE_MS)
      colours = coloursOf(season).map((to, i) => oldColours[i] + (to - oldColours[i]) * seasonChange)
    }
    map.triggerRepaint()
  }

  return {
    id: 'ground',
    type: 'custom',
    renderingMode: '2d',
    enabled,
    season,
    waves,

    onAdd(owner, gl) {
      map = owner
      // MapLibre skips onRemove when the style is switched; then the renderer is still there.
      renderer ??= createGroundRenderer(gl as WebGL2RenderingContext, lamps, () => owner.triggerRepaint())
    },

    onRemove() {
      renderer?.dispose()
      renderer = undefined
    },

    render(_gl, { defaultProjectionData }) {
      if (!renderer) return
      const now = performance.now()
      const elapsed = Math.min(now - lastFrame, MAX_FRAME_MS)
      lastFrame = now
      animate(this.enabled, this.season, elapsed)
      const zoomFade = Math.min(1, (map.getZoom() - MIN_ZOOM) / (FULL_ZOOM - MIN_ZOOM))
      lamps.opacity = shown * Math.max(0, zoomFade)
      if (shown === 0 || zoomFade <= 0) {
        renderer.pause()
        return
      }
      renderer.draw({
        mapMatrix: defaultProjectionData.mainMatrix,
        centre: MercatorCoordinate.fromLngLat(map.getCenter()),
        opacity: shown * zoomFade,
        colours,
        light: lighting.light,
        waves: this.waves,
        elapsed,
      })
    },
  }
}

/** Two colours per surface, one after the other, as the shader wants them. */
function coloursOf(season: Season) {
  const ofSeason = seasonSurfaces[season]
  const names = Object.keys(surfaces) as SurfaceName[]
  return new Float32Array(names.flatMap((name) => (ofSeason[name] ?? surfaces[name].colours).flat()))
}
