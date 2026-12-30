export type Season = 'spring' | 'summer' | 'autumn' | 'winter'
/** 'live' follows the calendar in Amsterdam. */
export type SeasonChoice = 'live' | Season

/** Red, green and blue from 0 to 1 */
export type Colour = [number, number, number]

export interface TreeLook {
  /** Each tree gets its own colour between these two. */
  leaves: [Colour, Colour]
  /** Some trees stand out: blossom in spring, still green in autumn. */
  accent: Colour
  accentShare: number
  /** How much of the crown has leaves, from 0 (bare) to 1 */
  leafiness: number
}

/** MapLibre raster paint properties for the aerial photo */
export interface GroundLook {
  'raster-saturation': number
  'raster-hue-rotate': number
  'raster-brightness-max': number
}

interface SeasonLook {
  label: string
  trees: TreeLook
  ground: GroundLook
}

/** In the order of the year. */
const seasons: Record<Season, SeasonLook> = {
  spring: {
    label: 'Spring',
    trees: {
      leaves: [[0.42, 0.53, 0.24], [0.58, 0.66, 0.34]],
      accent: [0.88, 0.7, 0.74],
      accentShare: 0.14,
      leafiness: 0.85,
    },
    ground: { 'raster-saturation': 0.12, 'raster-hue-rotate': 4, 'raster-brightness-max': 1 },
  },
  summer: {
    label: 'Summer',
    trees: {
      leaves: [[0.3, 0.39, 0.23], [0.44, 0.5, 0.3]],
      accent: [0.3, 0.39, 0.23],
      accentShare: 0,
      leafiness: 1,
    },
    ground: { 'raster-saturation': 0, 'raster-hue-rotate': 0, 'raster-brightness-max': 1 },
  },
  autumn: {
    label: 'Autumn',
    trees: {
      leaves: [[0.53, 0.31, 0.17], [0.74, 0.57, 0.25]],
      accent: [0.45, 0.47, 0.24],
      accentShare: 0.2,
      leafiness: 0.75,
    },
    ground: { 'raster-saturation': -0.1, 'raster-hue-rotate': -12, 'raster-brightness-max': 0.95 },
  },
  winter: {
    label: 'Winter',
    trees: {
      leaves: [[0.42, 0.33, 0.22], [0.5, 0.4, 0.27]],
      accent: [0.42, 0.33, 0.22],
      accentShare: 0,
      leafiness: 0,
    },
    ground: { 'raster-saturation': -0.45, 'raster-hue-rotate': 0, 'raster-brightness-max': 0.92 },
  },
}

export default seasons
