import type { Colour, TreeLook, TreeLooks } from '../../data/seasons'
import treeKinds from '../../data/treeKinds'

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const mixColours = (a: Colour, b: Colour, t: number) => a.map((c, i) => mix(c, b[i], t)) as Colour

const mixLook = (from: TreeLook, to: TreeLook, t: number): TreeLook => ({
  leaves: [
    mixColours(from.leaves[0], to.leaves[0], t),
    mixColours(from.leaves[1], to.leaves[1], t),
  ],
  leafiness: mix(from.leafiness, to.leafiness, t),
})

/** The looks part of the way from one season to another; t runs from 0 to 1. */
export function mixLooks(from: TreeLooks, to: TreeLooks, t: number) {
  return Object.fromEntries(
    treeKinds.map((kind) => [kind, mixLook(from[kind], to[kind], t)]),
  ) as TreeLooks
}
