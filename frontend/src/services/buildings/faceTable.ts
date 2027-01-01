// Walls and roof faces share one table on the GPU. Every corner of the mesh knows the number of its
// face, and the vertex shader looks up the measurements there. All values are uint16:
//
//          0              1              2              3      4     5      6               7
//   wall   width          left eave      right eave     base   peak  flags  storey height   random
//   roof   sample x       sample y       lowest         highest size flags  direction       random
//
// Measurements are in steps of FACE_STEP metres; the sample point is in position steps of the tile.
// A stepped wall has no eaves, but the place in the table (low and high part) where its heights per
// window column start. Those lie between the walls and the roofs.
// Number 0 is for everything else, such as the underside of a balcony.

export const FACE_VALUES = 8
export const FACE_STEP = 0.01

// Flags. For walls, the style is in the lowest four bits.
export const BLANK_WALL = 16
export const DOOR_WALL = 32
export const ROOF = 64
/** Its top has steps, such as a stair tower or a lower wing. */
export const STEPPED_WALL = 128

/** Set in the face number of corners that belong to the raised edge of a flat roof. */
export const ROOF_EDGE = 0x80000000

/** All corners of a tile, in metres; x to the east, y to the south, height above the ground. */
export interface Corners {
  x: Float32Array
  y: Float32Array
  height: Float32Array
  /** 3 x int8 per corner */
  normals: Int8Array
  building: Uint32Array
}

export const toSteps = (metres: number) => Math.min(65535, Math.max(0, Math.round(metres / FACE_STEP)))

/** An angle in radians as uint16, all the way round. */
export const toAngle = (angle: number) => Math.round((angle / (2 * Math.PI)) * 65536) & 65535

/** A random uint16 that stays the same for a building. */
export const randomOf = (building: number) => Math.imul(building + 1, 2654435761) >>> 16
