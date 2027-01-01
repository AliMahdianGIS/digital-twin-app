import type { Colour } from './seasons'

export type DayTime = 'day' | 'dusk' | 'night'
/** 'live' follows the sun in Amsterdam. */
export type DayTimeChoice = 'live' | DayTime

/** What the time of day decides; the weather changes it, see Light. */
export interface DayLight {
  /** What the daytime colours of everything are multiplied by */
  colour: Colour
  /** Street lamps, from 0 (off) to 1 */
  lamps: number
  /** Share of the windows with a lamp on, from 0 to 1 */
  windows: number
  /** Stars and moon, from 0 (invisible) to 1 */
  stars: number
  sky: Colour
  horizon: Colour
}

/** The light to draw */
export interface Light extends DayLight {
  /** Share of the sky with clouds, from 0 to 1, as for all of these */
  clouds: number
  /** Direct sunlight, which makes shadows: 0 when it is overcast */
  sun: number
  /** Snow that lies on things */
  snow: number
  /** Wet streets */
  wet: number
  /** Haze in the distance; its colour is that of the horizon */
  fog: number
}

interface DayTimeLook {
  label: string
  /** Height of the sun in degrees at which it looks like this */
  sun: number
  light: DayLight
}

/** From high to low sun; in between, the light is a mix of two. */
const dayTimes: Record<DayTime, DayTimeLook> = {
  day: {
    label: 'Day',
    sun: 8,
    light: {
      colour: [1, 1, 1], lamps: 0, windows: 0, stars: 0,
      sky: [0.561, 0.725, 0.863], horizon: [0.875, 0.91, 0.933],
    },
  },
  dusk: {
    label: 'Dusk',
    sun: -1,
    light: {
      colour: [0.58, 0.47, 0.5], lamps: 0.55, windows: 0.25, stars: 0.1,
      sky: [0.27, 0.31, 0.49], horizon: [0.93, 0.6, 0.42],
    },
  },
  night: {
    label: 'Night',
    sun: -9,
    light: {
      colour: [0.15, 0.185, 0.29], lamps: 1, windows: 0.45, stars: 1,
      sky: [0.02, 0.035, 0.085], horizon: [0.13, 0.125, 0.165],
    },
  },
}

/** Live: how many of the windows above are still lit at each hour, as people go to bed. Made up. */
export const AWAKE = [
  0.4, 0.2, 0.12, 0.1, 0.1, 0.18, 0.45, 0.8, 0.9, 0.9, 0.9, 0.9,
  0.9, 0.9, 0.9, 0.9, 1, 1, 1, 1, 1, 1, 0.9, 0.65,
]

export default dayTimes
