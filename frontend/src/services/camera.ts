import type { Box } from '../entities/TreeData'

// Camera maths. Matrices are 4 x 4, column by column, as WebGL wants them.

const EARTH_CIRCUMFERENCE = 40_075_016.686

/** Positions run from 0 to this across an area, on both axes. */
export const POSITION_MAX = 65535

/** Mercator stretches with latitude; one value is accurate to 0.3% across the city. */
export function mercatorPerMetreAt(latitude: number) {
  return 1 / (EARTH_CIRCUMFERENCE * Math.cos((latitude * Math.PI) / 180))
}

/** Map matrix (web mercator 0..1) changed to take position steps for x and y and metres for z. */
export function toPositionSteps(
  m: ArrayLike<number>,
  [west, north, width, height]: Float64Array,
  mercatorPerMetre: number,
) {
  const result = new Float64Array(16)
  for (let row = 0; row < 4; row++) {
    result[row] = (m[row] * width) / POSITION_MAX
    result[4 + row] = (m[4 + row] * height) / POSITION_MAX
    result[8 + row] = m[8 + row] * mercatorPerMetre
    result[12 + row] = m[row] * west + m[4 + row] * north + m[12 + row]
  }
  return result
}

/** Distance from the camera to a box of this height (metres), or null when it is outside the view. */
export function boxDepth(m: Float64Array, [x0, y0, x1, y1]: Box, height: number) {
  // A box is outside when all 8 corners are beyond the same edge of the view.
  let left = 0, right = 0, below = 0, above = 0, behind = 0
  let depth = Infinity
  for (let corner = 0; corner < 8; corner++) {
    const x = corner & 1 ? x1 : x0
    const y = corner & 2 ? y1 : y0
    const z = corner & 4 ? height : 0
    const clipX = m[0] * x + m[4] * y + m[8] * z + m[12]
    const clipY = m[1] * x + m[5] * y + m[9] * z + m[13]
    const clipW = m[3] * x + m[7] * y + m[11] * z + m[15]
    if (clipX < -clipW) left++
    if (clipX > clipW) right++
    if (clipY < -clipW) below++
    if (clipY > clipW) above++
    if (clipW <= 0) behind++
    depth = Math.min(depth, clipW)
  }
  return [left, right, below, above, behind].includes(8) ? null : depth
}
