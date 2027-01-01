import dayTimes, { AWAKE, type DayTime, type DayTimeChoice, type Light } from '../data/daylight'
import type { Colour } from '../data/seasons'
import { prefersReducedMotion, SEASON_CHANGE_MS } from './motion'

const AMSTERDAM = { latitude: 52.37, longitude: 4.9 }
const RADIANS = Math.PI / 180

const amsterdamTime = new Intl.DateTimeFormat('en', {
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
  timeZone: 'Europe/Amsterdam',
})

/** Height of the sun above the horizon of Amsterdam in degrees, accurate to a fraction of a degree. */
export function sunHeightAt(date: Date) {
  // The usual short formulas, counted in days from noon on 1 January 2000 (UTC).
  const days = date.getTime() / 86_400_000 - 10_957.5
  const anomaly = (357.529 + 0.98560028 * days) * RADIANS
  const longitude =
    (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RADIANS
  const tilt = 23.439 * RADIANS
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude))
  const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude))
  const turned = (280.4606 + 360.98564737 * days + AMSTERDAM.longitude) * RADIANS - ascension
  const latitude = AMSTERDAM.latitude * RADIANS
  return (
    Math.asin(
      Math.sin(latitude) * Math.sin(declination) +
        Math.cos(latitude) * Math.cos(declination) * Math.cos(turned),
    ) / RADIANS
  )
}

/** The button that looks most like the light at this moment. */
export function dayTimeAt(date = new Date()): DayTime {
  const sun = sunHeightAt(date)
  const { day, dusk, night } = dayTimes
  if (sun > (day.sun + dusk.sun) / 2) return 'day'
  return sun > (dusk.sun + night.sun) / 2 ? 'dusk' : 'night'
}

function lightAt(date: Date): Light {
  const sun = sunHeightAt(date)
  const { day, dusk, night } = dayTimes
  const [low, high] = sun < dusk.sun ? [night, dusk] : [dusk, day]
  const t = Math.min(1, Math.max(0, (sun - low.sun) / (high.sun - low.sun)))
  const light = mixLight(low.light, high.light, t)

  const parts = amsterdamTime.formatToParts(date)
  const valueOf = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  const hour = valueOf('hour')
  const awake = mix(AWAKE[hour], AWAKE[(hour + 1) % 24], valueOf('minute') / 60)
  return { ...light, windows: light.windows * awake }
}

/** The light to draw for a choice made in the interface. */
export function resolveLight(choice: DayTimeChoice): Light {
  return choice === 'live' ? lightAt(new Date()) : dayTimes[choice].light
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

function mixLight(from: Light, to: Light, t: number): Light {
  const mixColours = (a: Colour, b: Colour) => a.map((c, i) => mix(c, b[i], t)) as Colour
  return {
    colour: mixColours(from.colour, to.colour),
    lamps: mix(from.lamps, to.lamps, t),
    windows: mix(from.windows, to.windows, t),
    stars: mix(from.stars, to.stars, t),
    sky: mixColours(from.sky, to.sky),
    horizon: mixColours(from.horizon, to.horizon),
  }
}

export type Lighting = ReturnType<typeof createLighting>

/** The light on the map, shared by all layers, so that they change together. */
export function createLighting(start: Light) {
  let from = start
  let to = start
  let began = -Infinity
  const progress = () =>
    prefersReducedMotion() ? 1 : Math.min(1, (performance.now() - began) / SEASON_CHANGE_MS)

  return {
    get light() {
      const t = progress()
      return t === 1 ? to : mixLight(from, to, t)
    },
    get isChanging() {
      return progress() < 1
    },
    change(light: Light) {
      from = this.light // halfway a change, continue from there
      to = light
      began = performance.now()
    },
  }
}
