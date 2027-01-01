/** What the user can change about the waves on the water. */
export interface Waves {
  /** 1 = as designed */
  height: number
  /** Distance between the crests; 1 = as designed */
  size: number
  /** 1 = as designed, 0 stands still */
  speed: number
  /** Degrees on the compass where the wind comes from */
  wind: number
}

interface WaveSetting {
  label: string
  min: number
  max: number
  step: number
  default: number
  format: (value: number) => string
}

const percent = (value: number) => `${Math.round(value * 100)}%`
const WINDS = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest']

const waveSettings: Record<keyof Waves, WaveSetting> = {
  height: { label: 'Height', min: 0, max: 2, step: 0.1, default: 1, format: percent },
  size: { label: 'Length', min: 0.5, max: 2.5, step: 0.1, default: 1, format: percent },
  speed: { label: 'Speed', min: 0, max: 3, step: 0.1, default: 1, format: percent },
  wind: { label: 'Wind from', min: 0, max: 315, step: 45, default: 315, format: (value) => WINDS[value / 45] },
}

export const waveNames = Object.keys(waveSettings) as (keyof Waves)[]

/** Takes the good values from anything, such as an old save, and the defaults for the rest. */
export function toWaves(saved: unknown): Waves {
  const values = (typeof saved === 'object' && saved ? saved : {}) as Record<string, unknown>
  const valueOf = (name: keyof Waves) => {
    const { min, max, step, default: usual } = waveSettings[name]
    const value = values[name]
    if (typeof value !== 'number' || !(value >= min && value <= max)) return usual
    return name === 'wind' && value % step ? usual : value
  }
  return { height: valueOf('height'), size: valueOf('size'), speed: valueOf('speed'), wind: valueOf('wind') }
}

export const defaultWaves = toWaves(undefined)

export default waveSettings
