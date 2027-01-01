import type { Colour, Season } from './seasons'

/** Textures made in services/ground/groundPatterns.ts, in the order of its layers. */
export const PATTERNS = ['grain', 'bricks', 'tiles', 'blades', 'leaves', 'pebbles', 'planks', 'clouds'] as const

export type Pattern = (typeof PATTERNS)[number]

interface Surface {
  /** Large soft patches change between these two. */
  colours: [Colour, Colour]
  pattern: Pattern
  /** How clearly the pattern shows, from 0 to 1 */
  contrast: number
}

/** What the ground is made of. The order is the number of a surface in the mesh. */
const surfaces = {
  asphalt: { colours: [[0.33, 0.34, 0.355], [0.385, 0.39, 0.4]], pattern: 'grain', contrast: 0.35 },
  path: { colours: [[0.47, 0.46, 0.445], [0.53, 0.52, 0.5]], pattern: 'grain', contrast: 0.35 },
  brick: { colours: [[0.45, 0.35, 0.315], [0.52, 0.42, 0.375]], pattern: 'bricks', contrast: 0.7 },
  parking: { colours: [[0.36, 0.315, 0.305], [0.42, 0.37, 0.35]], pattern: 'bricks', contrast: 0.7 },
  paving: { colours: [[0.58, 0.57, 0.55], [0.655, 0.64, 0.61]], pattern: 'tiles', contrast: 0.55 },
  cyclePath: { colours: [[0.5, 0.27, 0.225], [0.56, 0.32, 0.265]], pattern: 'grain', contrast: 0.35 },
  cycleTiles: { colours: [[0.52, 0.3, 0.25], [0.58, 0.35, 0.29]], pattern: 'tiles', contrast: 0.55 },
  tramway: { colours: [[0.41, 0.405, 0.4], [0.47, 0.46, 0.45]], pattern: 'grain', contrast: 0.45 },
  ballast: { colours: [[0.38, 0.345, 0.31], [0.46, 0.42, 0.38]], pattern: 'pebbles', contrast: 0.9 },
  gravel: { colours: [[0.6, 0.53, 0.42], [0.67, 0.6, 0.48]], pattern: 'pebbles', contrast: 0.45 },
  sand: { colours: [[0.72, 0.65, 0.5], [0.78, 0.71, 0.56]], pattern: 'grain', contrast: 0.3 },
  earth: { colours: [[0.4, 0.34, 0.26], [0.47, 0.42, 0.31]], pattern: 'pebbles', contrast: 0.5 },
  grass: { colours: [[0.33, 0.43, 0.2], [0.42, 0.52, 0.25]], pattern: 'blades', contrast: 0.6 },
  shrubs: { colours: [[0.21, 0.31, 0.15], [0.29, 0.39, 0.19]], pattern: 'leaves', contrast: 0.9 },
  yard: { colours: [[0.48, 0.455, 0.41], [0.36, 0.42, 0.25]], pattern: 'leaves', contrast: 0.45 },
  water: { colours: [[0.12, 0.185, 0.205], [0.155, 0.23, 0.245]], pattern: 'clouds', contrast: 0 },
  deck: { colours: [[0.55, 0.53, 0.5], [0.6, 0.58, 0.55]], pattern: 'grain', contrast: 0.3 },
  wood: { colours: [[0.42, 0.35, 0.27], [0.5, 0.42, 0.33]], pattern: 'planks', contrast: 0.8 },
  stone: { colours: [[0.66, 0.65, 0.62], [0.72, 0.71, 0.68]], pattern: 'grain', contrast: 0.3 },
  rail: { colours: [[0.24, 0.235, 0.23], [0.28, 0.27, 0.26]], pattern: 'grain', contrast: 0.1 },
  shade: { colours: [[0.05, 0.05, 0.07], [0.05, 0.05, 0.07]], pattern: 'grain', contrast: 0 },
} satisfies Record<string, Surface>

/** Share of the snow that stays on the surfaces that are not simply covered. */
export const snowLeft: Partial<Record<SurfaceName, number>> = {
  asphalt: 0.35, cyclePath: 0.25, cycleTiles: 0.35, tramway: 0.4, rail: 0.1, brick: 0.6, water: 0, shade: 0,
}

/** Surfaces that rain sinks into; the others get wet and mirror the sky. */
export const soaksUp: SurfaceName[] = ['ballast', 'gravel', 'sand', 'earth', 'grass', 'shrubs', 'yard', 'water', 'shade']

export type SurfaceName = keyof typeof surfaces

/** What grows looks different through the year; the colours above are those of summer. */
export const seasonSurfaces: Record<Season, Partial<Record<SurfaceName, [Colour, Colour]>>> = {
  spring: {
    grass: [[0.36, 0.48, 0.2], [0.46, 0.58, 0.26]],
    shrubs: [[0.26, 0.37, 0.16], [0.36, 0.46, 0.22]],
    yard: [[0.48, 0.46, 0.41], [0.39, 0.46, 0.26]],
  },
  summer: {},
  autumn: {
    grass: [[0.38, 0.41, 0.2], [0.48, 0.47, 0.25]],
    shrubs: [[0.33, 0.27, 0.14], [0.42, 0.34, 0.17]],
    yard: [[0.47, 0.43, 0.36], [0.42, 0.39, 0.24]],
  },
  winter: {
    grass: [[0.34, 0.38, 0.24], [0.42, 0.45, 0.29]],
    shrubs: [[0.29, 0.27, 0.2], [0.36, 0.33, 0.25]],
    yard: [[0.46, 0.44, 0.4], [0.38, 0.39, 0.29]],
  },
}

export default surfaces as Record<SurfaceName, Surface>
