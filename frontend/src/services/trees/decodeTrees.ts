import type TreeData from '../../entities/TreeData'
import type { Cell } from '../../entities/TreeData'

// Reads the trees file. The binary layout is documented in the trees view in backend/core/views.py.

const HEADER_BYTES = 4 * Float64Array.BYTES_PER_ELEMENT
const POSITION_BYTES = 2 * Uint16Array.BYTES_PER_ELEMENT
const HEIGHT_BYTES = 1
const STYLE_BYTES = 1

/** Positions run from 0 to this across the area, on both axes. */
export const POSITION_MAX = 65535
// The backend sorts trees by a grid of 64 x 64 cells, each 1024 position steps wide.
const CELL_SHIFT = 10
const CELLS_PER_ROW = 64

export default function decodeTrees(buffer: ArrayBuffer): TreeData {
  const count = (buffer.byteLength - HEADER_BYTES) / (POSITION_BYTES + HEIGHT_BYTES + STYLE_BYTES)
  if (count === 0) {
    throw new Error('the database has no trees yet; run: python manage.py import_trees')
  }
  const heightsStart = HEADER_BYTES + count * POSITION_BYTES
  const stylesStart = heightsStart + count * HEIGHT_BYTES
  return {
    buffer,
    cells: groupByCell(new Uint16Array(buffer, HEADER_BYTES, count * 2)),
    area: new Float64Array(buffer, 0, 4),
    positionOffset: (tree) => HEADER_BYTES + tree * POSITION_BYTES,
    heightOffset: (tree) => heightsStart + tree * HEIGHT_BYTES,
    styleOffset: (tree) => stylesStart + tree * STYLE_BYTES,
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
