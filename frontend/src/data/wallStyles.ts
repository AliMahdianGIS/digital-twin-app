import type { Colour } from './seasons'

export interface WallStyle {
  /** The last year of construction for this style. */
  until: number
  /** Usual height of a storey in metres; fitted to the height of each building. */
  storey: number
  /** Metres from one window to the next; fitted to the width of each wall. */
  bay: number
  /** Width and height in metres, and how high the window starts above the floor. */
  window: { width: number; height: number; sill: number }
  /** How glazing bars divide each window. */
  panes: { columns: number; rows: number }
  /** Each building gets one of these. Brickwork runs from 0 (smooth plaster) to 1 (clear bricks). */
  walls: [Wall, Wall, Wall, Wall]
  frame: Colour
  /** How clear the light band under the roof is, from 0 to 1. */
  cornice: number
  door: Colour
}

type Wall = { colour: Colour; brickwork: number }

const brick = (...colour: Colour): Wall => ({ colour, brickwork: 1 })
const plaster = (...colour: Colour): Wall => ({ colour, brickwork: 0 })

/** From old to new. The register gives unknown, old buildings the year 1005, so they come first. */
const wallStyles: WallStyle[] = [
  {
    // Canal houses: narrow, with tall sash windows
    until: 1849,
    storey: 3.3,
    bay: 1.75,
    window: { width: 1.1, height: 2, sill: 0.7 },
    panes: { columns: 2, rows: 3 },
    walls: [brick(0.39, 0.28, 0.24), brick(0.31, 0.25, 0.23), brick(0.47, 0.36, 0.3), plaster(0.74, 0.71, 0.64)],
    frame: [0.9, 0.89, 0.84],
    cornice: 1,
    door: [0.1, 0.2, 0.16],
  },
  {
    // City expansion of the nineteenth century
    until: 1919,
    storey: 3.3,
    bay: 2,
    window: { width: 1.15, height: 1.95, sill: 0.75 },
    panes: { columns: 1, rows: 2 },
    walls: [brick(0.48, 0.33, 0.28), brick(0.42, 0.3, 0.26), brick(0.54, 0.42, 0.35), brick(0.61, 0.55, 0.45)],
    frame: [0.88, 0.87, 0.81],
    cornice: 0.8,
    door: [0.14, 0.18, 0.28],
  },
  {
    // Amsterdam School: warm brick and wide windows with many bars
    until: 1944,
    storey: 3,
    bay: 2.9,
    window: { width: 2, height: 1.5, sill: 0.95 },
    panes: { columns: 4, rows: 2 },
    walls: [brick(0.51, 0.34, 0.27), brick(0.45, 0.31, 0.25), brick(0.56, 0.41, 0.32), brick(0.4, 0.29, 0.24)],
    frame: [0.9, 0.88, 0.8],
    cornice: 0.25,
    door: [0.2, 0.28, 0.2],
  },
  {
    // After the war: pale brick and large windows
    until: 1974,
    storey: 2.85,
    bay: 3.1,
    window: { width: 2.3, height: 1.55, sill: 0.85 },
    panes: { columns: 2, rows: 1 },
    walls: [brick(0.62, 0.56, 0.47), brick(0.55, 0.47, 0.4), brick(0.66, 0.63, 0.56), plaster(0.7, 0.69, 0.66)],
    frame: [0.86, 0.86, 0.84],
    cornice: 0.4,
    door: [0.3, 0.2, 0.14],
  },
  {
    until: 1999,
    storey: 2.85,
    bay: 2.8,
    window: { width: 1.7, height: 1.5, sill: 0.9 },
    panes: { columns: 2, rows: 1 },
    walls: [brick(0.55, 0.44, 0.38), brick(0.64, 0.58, 0.49), brick(0.47, 0.37, 0.32), plaster(0.76, 0.75, 0.72)],
    frame: [0.82, 0.83, 0.82],
    cornice: 0.2,
    door: [0.18, 0.26, 0.34],
  },
  {
    // Now: dark frames and windows down to the floor
    until: Infinity,
    storey: 3,
    bay: 2.7,
    window: { width: 1.7, height: 2.25, sill: 0.25 },
    panes: { columns: 2, rows: 1 },
    walls: [brick(0.39, 0.34, 0.32), brick(0.6, 0.53, 0.46), plaster(0.78, 0.77, 0.74), brick(0.45, 0.36, 0.31)],
    frame: [0.2, 0.21, 0.22],
    cornice: 0,
    door: [0.16, 0.17, 0.18],
  },
]

/** Tall modern buildings: rows of glass. */
const tower: WallStyle = {
  until: Infinity,
  storey: 3.4,
  bay: 1.8,
  window: { width: 1.62, height: 2.1, sill: 0.8 },
  panes: { columns: 1, rows: 1 },
  walls: [plaster(0.62, 0.62, 0.6), plaster(0.46, 0.47, 0.48), plaster(0.72, 0.71, 0.68), plaster(0.54, 0.5, 0.45)],
  frame: [0.34, 0.35, 0.36],
  cornice: 0,
  door: [0.2, 0.21, 0.22],
}

const TOWER_HEIGHT = 32 // metres
const FIRST_TOWER_YEAR = 1955

/** All styles; a wall refers to one by its place in this list (at most 16). */
export const allWallStyles = [...wallStyles, tower]

/** @param height of the walls, in metres */
export function wallStyleOf(year: number, height: number) {
  if (height > TOWER_HEIGHT && year >= FIRST_TOWER_YEAR) return allWallStyles.indexOf(tower)
  return wallStyles.findIndex(({ until }) => year <= until)
}
