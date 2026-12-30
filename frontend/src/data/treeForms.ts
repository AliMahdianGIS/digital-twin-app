/** A height and how far the crown reaches there, both as a share of the tree's height. */
type ProfilePoint = [height: number, radius: number]

export type LeafPicture = 'leaves' | 'needles' | 'strands'
export type BarkPicture = 'bark' | 'birchBark' | 'pineBark'

export interface TreeForm {
  /** Where the middles of the leaf clumps are, from the bottom of the crown to the top */
  crown: ProfilePoint[]
  /** Radius of a clump of leaves */
  clump: number
  /** How much smaller the clumps get where the crown is narrow, from 0 to 1 */
  taper: number
  /** Height of a clump compared to its width */
  clumpHeight: number
  leaves: LeafPicture
  bark: BarkPicture
  trunkRadius: number
  trunkTop: number
  /** Steepness of the branches: 0 is level, 1 is 45 degrees up */
  branchRise: number
}

/** The shapes of trees, in the order of the numbers in backend/core/species.py. */
const treeForms: TreeForm[] = [
  // Round: limes, elms, maples and everything without a form of its own
  {
    crown: [[0.36, 0.13], [0.5, 0.23], [0.68, 0.22], [0.84, 0.1], [0.88, 0.02]],
    clump: 0.15, taper: 0.4, clumpHeight: 0.9, leaves: 'leaves',
    bark: 'bark', trunkRadius: 0.022, trunkTop: 0.62, branchRise: 1.1,
  },
  // Broad: oaks, planes, beeches, chestnuts
  {
    crown: [[0.36, 0.2], [0.48, 0.31], [0.64, 0.29], [0.8, 0.15], [0.86, 0.03]],
    clump: 0.15, taper: 0.4, clumpHeight: 0.85, leaves: 'leaves',
    bark: 'bark', trunkRadius: 0.03, trunkTop: 0.58, branchRise: 0.8,
  },
  // Feathery: ashes, willows, honey locusts, black locusts
  {
    crown: [[0.4, 0.1], [0.55, 0.2], [0.74, 0.19], [0.88, 0.08], [0.91, 0.02]],
    clump: 0.13, taper: 0.4, clumpHeight: 0.95, leaves: 'leaves',
    bark: 'bark', trunkRadius: 0.019, trunkTop: 0.68, branchRise: 1.4,
  },
  // Birch
  {
    crown: [[0.3, 0.09], [0.45, 0.135], [0.65, 0.12], [0.85, 0.05], [0.93, 0.01]],
    clump: 0.1, taper: 0.4, clumpHeight: 1.25, leaves: 'leaves',
    bark: 'birchBark', trunkRadius: 0.014, trunkTop: 0.85, branchRise: 1.4,
  },
  // Weeping: weeping willows and hanging garden forms
  {
    crown: [[0.36, 0.25], [0.52, 0.26], [0.68, 0.17], [0.78, 0.03]],
    clump: 0.16, taper: 0.4, clumpHeight: 1.35, leaves: 'strands',
    bark: 'bark', trunkRadius: 0.028, trunkTop: 0.62, branchRise: 1,
  },
  // Column: Lombardy poplars and other narrow garden forms
  {
    crown: [[0.16, 0.04], [0.3, 0.07], [0.55, 0.07], [0.8, 0.04], [0.92, 0.01]],
    clump: 0.075, taper: 0.4, clumpHeight: 1.7, leaves: 'leaves',
    bark: 'bark', trunkRadius: 0.016, trunkTop: 0.75, branchRise: 3,
  },
  // Low: cherries, apples, hawthorns, magnolias
  {
    crown: [[0.36, 0.2], [0.5, 0.29], [0.66, 0.27], [0.82, 0.12], [0.85, 0.03]],
    clump: 0.15, taper: 0.4, clumpHeight: 0.8, leaves: 'leaves',
    bark: 'bark', trunkRadius: 0.024, trunkTop: 0.5, branchRise: 0.9,
  },
  // Cone: spruces, cypresses, redwoods, larches
  {
    crown: [[0.14, 0.16], [0.35, 0.115], [0.65, 0.055], [0.94, 0]],
    clump: 0.135, taper: 0.72, clumpHeight: 1, leaves: 'needles',
    bark: 'bark', trunkRadius: 0.018, trunkTop: 0.95, branchRise: 0,
  },
  // Pine
  {
    crown: [[0.58, 0.13], [0.68, 0.21], [0.82, 0.18], [0.92, 0.05]],
    clump: 0.12, taper: 0.4, clumpHeight: 0.6, leaves: 'needles',
    bark: 'pineBark', trunkRadius: 0.019, trunkTop: 0.86, branchRise: 0.4,
  },
]

export default treeForms
