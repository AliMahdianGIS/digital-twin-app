import type { TreeKind } from './treeKinds'

export type Season = 'spring' | 'summer' | 'autumn' | 'winter'
/** 'live' follows the calendar in Amsterdam. */
export type SeasonChoice = 'live' | Season

/** Red, green and blue from 0 to 1 */
export type Colour = [number, number, number]

export interface TreeLook {
  /** Each tree gets its own colour between these two; for blossom trees in spring, the blossom. Leaves in full sun come out about twice as bright. */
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

const freshGreen: TreeLook = { leaves: [[0.28, 0.34, 0.16], [0.4, 0.44, 0.23]], leafiness: 0.85 }
const green: TreeLook = { leaves: [[0.22, 0.27, 0.15], [0.33, 0.375, 0.21]], leafiness: 1 }
const bare: TreeLook = { leaves: [[0.42, 0.33, 0.22], [0.5, 0.4, 0.27]], leafiness: 0 }

/** The same all year. */
const evergreens = {
  evergreen: { leaves: [[0.16, 0.22, 0.13], [0.23, 0.29, 0.16]], leafiness: 1 },
  conifer: { leaves: [[0.14, 0.21, 0.15], [0.21, 0.28, 0.2]], leafiness: 1 },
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
      purple: { leaves: [[0.31, 0.16, 0.16], [0.4, 0.22, 0.21]], leafiness: 0.85 },
      whiteBlossom: { leaves: [[0.73, 0.71, 0.66], [0.81, 0.79, 0.75]], leafiness: 0.85 },
      pinkBlossom: { leaves: [[0.75, 0.5, 0.57], [0.79, 0.62, 0.67]], leafiness: 0.85 },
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
      purple: { leaves: [[0.22, 0.12, 0.13], [0.3, 0.17, 0.17]], leafiness: 1 },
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
      other: { leaves: [[0.28, 0.3, 0.15], [0.39, 0.35, 0.18]], leafiness: 0.75 },
      yellow: { leaves: [[0.41, 0.32, 0.13], [0.53, 0.42, 0.18]], leafiness: 0.75 },
      brown: { leaves: [[0.31, 0.22, 0.12], [0.41, 0.29, 0.15]], leafiness: 0.8 },
      red: { leaves: [[0.37, 0.15, 0.1], [0.49, 0.24, 0.12]], leafiness: 0.75 },
      purple: { leaves: [[0.34, 0.16, 0.14], [0.45, 0.23, 0.17]], leafiness: 0.7 },
      whiteBlossom: { leaves: [[0.52, 0.32, 0.18], [0.63, 0.45, 0.24]], leafiness: 0.65 },
      pinkBlossom: { leaves: [[0.54, 0.29, 0.18], [0.64, 0.4, 0.23]], leafiness: 0.65 },
      ...evergreens,
      bareConifer: { leaves: [[0.44, 0.26, 0.15], [0.56, 0.37, 0.2]], leafiness: 0.85 },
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
