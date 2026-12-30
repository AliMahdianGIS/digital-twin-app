/** x0, y0, x1, y1 in position steps */
export type Box = [number, number, number, number]

/** Trees standing close together, stored as one run in the file. */
export interface Cell {
  first: number
  count: number
  box: Box
}

export default interface TreeData {
  buffer: ArrayBuffer
  cells: Cell[]
  /** west, north, width, height in web mercator 0..1 */
  area: Float64Array
  /** Where the position, height and style (kind and form) of a tree start in the buffer, in bytes. */
  positionOffset: (tree: number) => number
  heightOffset: (tree: number) => number
  styleOffset: (tree: number) => number
}
