import type { Light } from '../../data/daylight'
import { MERCATOR_PER_METRE } from '../camera'
import { LAMP_MAP_METRES, lampStrength, type StreetLamps } from './streetLamps'

// The light on the ground, buildings and trees: that of the sky plus that of street lamps.

const LAMP_UNIT = 2 // texture unit; the layers use 0 and 1 themselves
const MAP_SIZE = LAMP_MAP_METRES * MERCATOR_PER_METRE

/** Precision is spelled out, because both kinds of shader include this. */
export const lightSource = `
uniform highp vec3 u_light;
uniform highp float u_lamps;
uniform highp vec4 u_lamp_area; // from the caller's units to the lamp map: offset and scale
uniform mediump sampler2D u_lamp_map;

/** To multiply a daytime colour with; height in metres. */
highp vec3 lightAt(highp vec2 place, highp float height) {
  highp vec2 at = u_lamp_area.xy + place * u_lamp_area.zw;
  highp vec2 rim = abs(at - 0.5) * 2.0;
  highp float lamp = textureLod(u_lamp_map, at, 0.0).r;
  lamp *= u_lamps * (1.0 - smoothstep(0.8, 1.0, max(rim.x, rim.y))) * (1.0 - smoothstep(3.0, 11.0, height));
  return u_light + vec3(1.0, 0.66, 0.33) * lamp;
}`

/** Returns a function that fills in the uniforms above; the program must be in use. */
export function createLightSetter(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const light = gl.getUniformLocation(program, 'u_light')
  const strength = gl.getUniformLocation(program, 'u_lamps')
  const area = gl.getUniformLocation(program, 'u_lamp_area')
  const map = gl.getUniformLocation(program, 'u_lamp_map')

  /** @param units where the caller's 0, 0 is in web mercator 0..1, and the size of its units there */
  return (now: Light, lamps: StreetLamps, units: { x: number; y: number; width: number; height: number }) => {
    gl.uniform3fv(light, now.colour)
    gl.uniform1f(strength, lampStrength(now, lamps))
    gl.uniform4f(
      area,
      (units.x - lamps.west) / MAP_SIZE,
      (units.y - lamps.north) / MAP_SIZE,
      units.width / MAP_SIZE,
      units.height / MAP_SIZE,
    )
    gl.uniform1i(map, LAMP_UNIT)
    gl.activeTexture(gl.TEXTURE0 + LAMP_UNIT)
    gl.bindTexture(gl.TEXTURE_2D, lamps.map)
  }
}
