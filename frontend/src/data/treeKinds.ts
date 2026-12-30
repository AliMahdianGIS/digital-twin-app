/** Species with the same colours through the year, in the order of the numbers in backend/core/species.py. */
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

export default treeKinds
