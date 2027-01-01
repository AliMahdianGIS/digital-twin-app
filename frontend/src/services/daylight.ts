import dayTimes, { AWAKE, type DayLight, type DayTime, type DayTimeChoice, type Light } from '../data/daylight'
import type { Colour } from '../data/seasons'
import type { Conditions } from '../data/weather'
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

function lightAt(date: Date): DayLight {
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

/** The light to draw for a choice of time made in the interface, in this weather. */
export function resolveLight(choice: DayTimeChoice, weather: Conditions): Light {
  return withWeather(choice === 'live' ? lightAt(new Date()) : dayTimes[choice].light, weather)
}

function withWeather(light: DayLight, { clouds, rain, snowfall, snow, fog }: Conditions): Light {
  const gloom = clouds * clouds // a few clouds do not hide the sun
  const greyOf = (colour: Colour, brightness: number) => {
    const grey = ((colour[0] + colour[1] + colour[2]) / 3) * brightness
    return [grey, grey, grey] as Colour
  }
  const darken = (colour: Colour, by: number) => colour.map((c) => c * (1 - by)) as Colour
  const horizon = darken(mixColours(light.horizon, greyOf(light.horizon, 0.93), gloom), 0.18 * rain)
  const sky = mixColours(light.sky, greyOf(horizon, 0.84), gloom)
  return {
    ...light,
    colour: darken(mixColours(light.colour, greyOf(light.colour, 1), 0.5 * gloom), 0.18 * gloom + 0.12 * rain),
    stars: light.stars * (1 - gloom) * (1 - fog),
    sky: mixColours(sky, horizon, fog),
    horizon,
    clouds,
    sun: (1 - gloom) * (1 - fog),
    snow,
    wet: Math.min(1, rain * 2),
    fog: Math.min(1, fog + 0.2 * rain + 0.3 * snowfall),
  }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

const mixColours = (a: Colour, b: Colour, t: number) => a.map((c, i) => mix(c, b[i], t)) as Colour

/** Mixes every value of two lights. */
function mixLight<T extends DayLight>(from: T, to: T, t: number): T {
  const mixed = Object.entries(from).map(([name, a]: [string, number | Colour]) => {
    const b = to[name as keyof T] as number | Colour
    return [name, typeof a === 'number' ? mix(a, b as number, t) : mixColours(a, b as Colour, t)]
  })
  return Object.fromEntries(mixed) as T
}

/** With what depends on the camera. */
export interface MapLight extends Light {
  /** How far away things are half lost in full fog, in the units of w on the screen */
  reach: number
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
    /** Fog follows the camera, or there would be nothing to see from high up. Set by the sky layer, which is drawn first. */
    reach: 1,
    get light(): MapLight {
      const t = progress()
      return { ...(t === 1 ? to : mixLight(from, to, t)), reach: this.reach }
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
