import type { Light } from '../../data/daylight'
import { CITY } from '../camera'

// Street lamps come in with the ground tiles. lampLayer.ts draws them into a small texture, the
// lamp map, where the ground, buildings and trees look up how much lamplight falls on them.

/** Width of the lamp map in metres; the streets reach less far from the centre than half of this. */
export const LAMP_MAP_METRES = 2048

export type StreetLamps = ReturnType<typeof createStreetLamps>

export function createStreetLamps() {
  const tiles = new Map<string, Float32Array>()
  return {
    /** x and y per lamp, in metres from CITY, per ground tile */
    tiles,
    /** Goes up when tiles change. */
    version: 0,
    /** The streets fade in and out, and their lamps with them. */
    opacity: 0,
    /** Lamp map, and its north-west corner in web mercator 0..1 */
    map: null as WebGLTexture | null,
    west: CITY.x,
    north: CITY.y,

    add(key: string, lamps: Float32Array) {
      if (lamps.length === 0) return
      tiles.set(key, lamps)
      this.version++
    },

    remove(key: string) {
      if (tiles.delete(key)) this.version++
    },
  }
}

/** Lamps that are on and in a part of the map where streets show. */
export const lampStrength = (light: Light, lamps: StreetLamps) => light.lamps * lamps.opacity
