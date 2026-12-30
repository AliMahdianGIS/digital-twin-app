// Loads the trees. The binary layout is documented in the trees view in backend/core/views.py.

const TREES_URL = '/api/trees/'
const HEADER_BYTES = 4 * Float64Array.BYTES_PER_ELEMENT
const POSITION_BYTES = 2 * Uint16Array.BYTES_PER_ELEMENT
const HEIGHT_BYTES = 1

/** Positions run from 0 to this across the area, on both axes. */
export const POSITION_MAX = 65535
// The backend sorts trees by a grid of 64 x 64 cells, each 1024 position steps wide.
const CELL_SHIFT = 10
const CELLS_PER_ROW = 64

/** x0, y0, x1, y1 in position steps */
export type Box = [number, number, number, number]

/** Trees standing close together, stored as one run in the file. */
export type Cell = { first: number; count: number; box: Box }

export type TreeData = {
  buffer: ArrayBuffer
  cells: Cell[]
  /** west, north, width, height in web mercator 0..1 */
  area: Float64Array
  /** Where the position and height of a tree start in the buffer, in bytes. */
  positionOffset: (tree: number) => number
  heightOffset: (tree: number) => number
}

let treeData: Promise<TreeData> | undefined

/** Downloads the trees once; later calls share the same result. */
export function loadTrees() {
  treeData ??= fetchTrees().catch((error) => {
    treeData = undefined // allow a retry the next time the layer is added
    throw error
  })
  return treeData
}

async function fetchTrees() {
  const response = await fetch(TREES_URL)
  // Not just response.ok: download managers such as IDM can swallow the data and answer 204.
  if (response.status !== 200) throw new Error(`${TREES_URL} answered ${response.status}`)
  return decodeTrees(await response.arrayBuffer())
}

function decodeTrees(buffer: ArrayBuffer): TreeData {
  const count = (buffer.byteLength - HEADER_BYTES) / (POSITION_BYTES + HEIGHT_BYTES)
  if (count === 0) {
    throw new Error('the database has no trees yet; run: python manage.py import_trees')
  }
  const heightsStart = HEADER_BYTES + count * POSITION_BYTES
  return {
    buffer,
    cells: groupByCell(new Uint16Array(buffer, HEADER_BYTES, count * 2)),
    area: new Float64Array(buffer, 0, 4),
    positionOffset: (tree) => HEADER_BYTES + tree * POSITION_BYTES,
    heightOffset: (tree) => heightsStart + tree * HEIGHT_BYTES,
  }
}

/** Trees are sorted by cell, so each cell is one run with its own bounding box. */
function groupByCell(positions: Uint16Array) {
  const cells: Cell[] = []
  let currentKey = -1
  for (let tree = 0; tree < positions.length / 2; tree++) {
    const x = positions[tree * 2]
    const y = positions[tree * 2 + 1]
    const key = (y >> CELL_SHIFT) * CELLS_PER_ROW + (x >> CELL_SHIFT)
    if (key !== currentKey) {
      cells.push({ first: tree, count: 0, box: [x, y, x, y] })
      currentKey = key
    }
    const cell = cells[cells.length - 1]
    const [x0, y0, x1, y1] = cell.box
    cell.count++
    cell.box = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)]
  }
  return cells
}
