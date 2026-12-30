import type { TreeKind } from './treeKinds'

export type Season = 'spring' | 'summer' | 'autumn' | 'winter'
/** 'live' follows the calendar in Amsterdam. */
export type SeasonChoice = 'live' | Season

/** Red, green and blue from 0 to 1 */
export type Colour = [number, number, number]

export interface TreeLook {
  /** Each tree gets its own colour between these two; for blossom trees in spring, the blossom. */
  leaves: [Colour, Colour]
  /** How much of the crown has leaves, from 0 (bare) to 1 */
  leafiness: number
}

export type TreeLooks = Record<TreeKind, TreeLook>

/** MapLibre raster paint properties for the aerial photo */
export interface GroundLook {
  'raster-saturation': number
  'raster-hue-rotate': number
  'raster-brightness-max': number
}

interface SeasonLook {
  label: string
  trees: TreeLooks
  ground: GroundLook
}

const freshGreen: TreeLook = { leaves: [[0.42, 0.53, 0.24], [0.58, 0.66, 0.34]], leafiness: 0.85 }
const green: TreeLook = { leaves: [[0.3, 0.39, 0.23], [0.44, 0.5, 0.3]], leafiness: 1 }
const bare: TreeLook = { leaves: [[0.42, 0.33, 0.22], [0.5, 0.4, 0.27]], leafiness: 0 }

/** The same all year. */
const evergreens = {
  evergreen: { leaves: [[0.17, 0.27, 0.17], [0.26, 0.35, 0.21]], leafiness: 1 },
  conifer: { leaves: [[0.15, 0.26, 0.19], [0.25, 0.35, 0.27]], leafiness: 1 },
} satisfies Partial<TreeLooks>

/** In the order of the year. */
const seasons: Record<Season, SeasonLook> = {
  spring: {
    label: 'Spring',
    trees: {
      other: freshGreen,
      yellow: freshGreen,
      brown: freshGreen,
      red: freshGreen,
      purple: { leaves: [[0.45, 0.24, 0.24], [0.56, 0.32, 0.3]], leafiness: 0.85 },
      whiteBlossom: { leaves: [[0.86, 0.85, 0.79], [0.95, 0.93, 0.9]], leafiness: 0.85 },
      pinkBlossom: { leaves: [[0.86, 0.6, 0.68], [0.93, 0.76, 0.8]], leafiness: 0.85 },
      ...evergreens,
      bareConifer: freshGreen,
    },
    ground: { 'raster-saturation': 0.12, 'raster-hue-rotate': 4, 'raster-brightness-max': 1 },
  },
  summer: {
    label: 'Summer',
    trees: {
      other: green,
      yellow: green,
      brown: green,
      red: green,
      purple: { leaves: [[0.3, 0.16, 0.18], [0.4, 0.22, 0.22]], leafiness: 1 },
      whiteBlossom: green,
      pinkBlossom: green,
      ...evergreens,
      bareConifer: green,
    },
    ground: { 'raster-saturation': 0, 'raster-hue-rotate': 0, 'raster-brightness-max': 1 },
  },
  autumn: {
    label: 'Autumn',
    trees: {
      other: { leaves: [[0.42, 0.45, 0.24], [0.6, 0.53, 0.27]], leafiness: 0.75 },
      yellow: { leaves: [[0.58, 0.46, 0.21], [0.75, 0.63, 0.3]], leafiness: 0.75 },
      brown: { leaves: [[0.47, 0.31, 0.17], [0.62, 0.43, 0.22]], leafiness: 0.8 },
      red: { leaves: [[0.55, 0.18, 0.13], [0.74, 0.33, 0.17]], leafiness: 0.75 },
      purple: { leaves: [[0.42, 0.17, 0.15], [0.55, 0.26, 0.17]], leafiness: 0.7 },
      whiteBlossom: { leaves: [[0.63, 0.36, 0.17], [0.76, 0.52, 0.24]], leafiness: 0.65 },
      pinkBlossom: { leaves: [[0.66, 0.32, 0.17], [0.78, 0.46, 0.22]], leafiness: 0.65 },
      ...evergreens,
      bareConifer: { leaves: [[0.54, 0.3, 0.15], [0.68, 0.42, 0.2]], leafiness: 0.85 },
    },
    ground: { 'raster-saturation': -0.1, 'raster-hue-rotate': -12, 'raster-brightness-max': 0.95 },
  },
  winter: {
    label: 'Winter',
    trees: {
      other: bare,
      yellow: bare,
      brown: bare,
      red: bare,
      purple: bare,
      whiteBlossom: bare,
      pinkBlossom: bare,
      ...evergreens,
      bareConifer: bare,
    },
    ground: { 'raster-saturation': -0.45, 'raster-hue-rotate': 0, 'raster-brightness-max': 0.92 },
  },
}

export default seasons
