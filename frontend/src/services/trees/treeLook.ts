import type { Colour, TreeLook } from '../../data/seasons'

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const mixColours = (a: Colour, b: Colour, t: number) => a.map((c, i) => mix(c, b[i], t)) as Colour

/** The look part of the way from one season to another; t runs from 0 to 1. */
export function mixLooks(from: TreeLook, to: TreeLook, t: number): TreeLook {
  return {
    leaves: [
      mixColours(from.leaves[0], to.leaves[0], t),
      mixColours(from.leaves[1], to.leaves[1], t),
    ],
    accent: mixColours(from.accent, to.accent, t),
    accentShare: mix(from.accentShare, to.accentShare, t),
    leafiness: mix(from.leafiness, to.leafiness, t),
  }
}
