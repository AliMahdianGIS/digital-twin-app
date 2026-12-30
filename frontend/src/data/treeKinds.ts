/** Species that look alike, in the order of the numbers in backend/core/species.py. */
const treeKinds = [
  'other',
  'yellow',
  'brown',
  'red',
  'purple',
  'whiteBlossom',
  'pinkBlossom',
  'evergreen',
  'conifer',
  'bareConifer',
] as const

export type TreeKind = (typeof treeKinds)[number]

/** Kinds with a pointed crown; all others have a round one. */
export const pointedKinds: TreeKind[] = ['conifer', 'bareConifer']

export default treeKinds
