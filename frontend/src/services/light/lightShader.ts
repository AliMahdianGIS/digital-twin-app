import { MERCATOR_PER_METRE } from '../camera'
import type { MapLight } from '../daylight'
import { LAMP_MAP_METRES, lampStrength, type StreetLamps } from './streetLamps'

// The light on the ground, buildings and trees: that of the sky plus that of street lamps.

const LAMP_UNIT = 2 // texture unit; the layers use 0 and 1 themselves
const MAP_SIZE = LAMP_MAP_METRES * MERCATOR_PER_METRE

/** Precision is spelled out, because both kinds of shader include this. */
export const lightSource = `
uniform highp vec3 u_light;
uniform highp float u_sun; // direct sunlight, 0 when overcast
uniform highp float u_snow; // lying on everything
uniform highp float u_wet;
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
}

/** How much light a side catches, from 0 to 1. Under clouds it comes from above, not from the sun. */
highp float sunlightOn(highp vec3 normal) {
  // From the south-east; y points south.
  highp float sun = 0.5 + 0.5 * dot(normal, normalize(vec3(0.5, 0.5, 0.7)));
  return mix(0.5 + 0.35 * normal.z, sun, u_sun);
}

const highp vec3 SNOW = vec3(0.9, 0.925, 0.96);`

/** Fragment shaders only. */
export const hazeSource = `
uniform highp vec4 u_haze; // colour, amount
uniform highp float u_reach;

/** How much of what is here is lost in the haze. */
highp float hazeHere() {
  highp float far = 1.0 / (gl_FragCoord.w * u_reach);
  return 1.0 - exp(-0.7 * u_haze.a * far * sqrt(far));
}

highp vec3 inHaze(highp vec3 colour) {
  return mix(colour, u_haze.rgb, hazeHere());
}`

/** Returns a function that fills in the uniforms above; the program must be in use. */
export function createLightSetter(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const light = gl.getUniformLocation(program, 'u_light')
  const sun = gl.getUniformLocation(program, 'u_sun')
  const snow = gl.getUniformLocation(program, 'u_snow')
  const wet = gl.getUniformLocation(program, 'u_wet')
  const setHaze = createHazeSetter(gl, program)
  const strength = gl.getUniformLocation(program, 'u_lamps')
  const area = gl.getUniformLocation(program, 'u_lamp_area')
  const map = gl.getUniformLocation(program, 'u_lamp_map')

  /** @param units where the caller's 0, 0 is in web mercator 0..1, and the size of its units there */
  return (now: MapLight, lamps: StreetLamps, units: { x: number; y: number; width: number; height: number }) => {
    gl.uniform3fv(light, now.colour)
    gl.uniform1f(sun, now.sun)
    gl.uniform1f(snow, now.snow)
    gl.uniform1f(wet, now.wet)
    setHaze(now)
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

/** The same for hazeSource alone. */
export function createHazeSetter(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const haze = gl.getUniformLocation(program, 'u_haze')
  const reach = gl.getUniformLocation(program, 'u_reach')
  return (now: MapLight) => {
    gl.uniform4f(haze, ...now.horizon, now.fog)
    gl.uniform1f(reach, now.reach)
  }
}
