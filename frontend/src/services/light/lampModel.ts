// The model of a street lamp, after the lanterns along the canals of Amsterdam. Made in code, like the trees.

/** Floats per corner: place (3), normal (3), place across its face from -1 to 1, 1 for glass */
export const FLOATS_PER_CORNER = 8
/** Height of the flame, in metres */
export const BULB_HEIGHT = 4.15

/** Goes around the post: radius and height at the bottom, then at the top, in metres. */
type Band = [number, number, number, number]

const GLASS: Band = [0.13, 3.85, 0.24, 4.4]

const IRON: Band[] = [
  // Foot
  [0.17, 0, 0.17, 0.12], [0.17, 0.12, 0.125, 0.2], [0.125, 0.2, 0.115, 0.75], [0.15, 0.75, 0.15, 0.81],
  [0.15, 0.81, 0.065, 1],
  // Shaft, with a ring near the top
  [0.062, 1, 0.045, 3.5], [0.045, 3.5, 0.085, 3.55], [0.085, 3.55, 0.045, 3.63],
  // Holder of the lantern
  [0.045, 3.63, 0.05, 3.74], [0.05, 3.74, 0.145, 3.85],
  // Roof, chimney and tip
  [0.24, 4.4, 0.275, 4.4], [0.275, 4.4, 0.275, 4.45], [0.275, 4.45, 0.11, 4.67], [0.11, 4.67, 0.11, 4.77],
  [0.145, 4.77, 0.03, 4.88], [0.03, 4.88, 0, 5.05],
]

/** For lamps further away */
const SIMPLE_IRON: Band[] = [
  [0.14, 0, 0.12, 0.8], [0.06, 0.8, 0.05, 3.85], [0.275, 4.4, 0.1, 4.68], [0.12, 4.68, 0, 5],
]

/** Triangles of both models; the near one comes first. */
export function buildLampModels() {
  const near = [...IRON.flatMap((band) => around(band, 6)), ...around(GLASS, 6, 1), ...ladderBar()]
  const far = [...SIMPLE_IRON.flatMap((band) => around(band, 4)), ...around(GLASS, 4, 1)]
  return {
    corners: new Float32Array([...near, ...far]),
    nearCount: near.length / FLOATS_PER_CORNER,
    farCount: far.length / FLOATS_PER_CORNER,
  }
}

type Point = [number, number, number]

function around([r0, z0, r1, z1]: Band, sides: number, glass = 0) {
  return Array.from({ length: sides }, (_, side) => {
    const [a, b] = [side, side + 1].map((corner) => (corner / sides) * 2 * Math.PI)
    const middle = (a + b) / 2
    // The middle of a side is closer to the axis than its corners.
    const slope = (r0 - r1) * Math.cos(Math.PI / sides)
    const length = Math.hypot(slope, z1 - z0)
    const out = (z1 - z0) / length
    const at = (angle: number, r: number, z: number): Point => [Math.cos(angle) * r, Math.sin(angle) * r, z]
    return face(
      [at(a, r0, z0), at(b, r0, z0), at(b, r1, z1), at(a, r1, z1)],
      [Math.cos(middle) * out, Math.sin(middle) * out, slope / length],
      glass,
    )
  }).flat()
}

/** The bar under the lantern, where the lamplighter put his ladder. */
function ladderBar() {
  const [x, y, low, high] = [0.32, 0.018, 3.4, 3.436]
  return [
    ...face([[-x, -y, low], [x, -y, low], [x, -y, high], [-x, -y, high]], [0, -1, 0]),
    ...face([[x, y, low], [-x, y, low], [-x, y, high], [x, y, high]], [0, 1, 0]),
    ...face([[-x, -y, high], [x, -y, high], [x, y, high], [-x, y, high]], [0, 0, 1]),
  ]
}

function face(corners: [Point, Point, Point, Point], normal: Point, glass = 0) {
  return [0, 1, 2, 0, 2, 3].flatMap((i) => [...corners[i], ...normal, i === 1 || i === 2 ? 1 : -1, glass])
}
