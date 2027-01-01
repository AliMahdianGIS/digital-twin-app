import type { Map } from 'maplibre-gl'
import { type Conditions, NO_WEATHER } from '../data/weather'
import type { Lighting } from './daylight'
import { prefersReducedMotion, SEASON_CHANGE_MS } from './motion'

// Falling rain and snow, on a canvas of their own over the map: the map itself can then stand
// still, as drawing all of it for every frame would be far more work.

const MAX_FRAME_MS = 50
const MAX_PIXEL_RATIO = 1.5
const NEAR = 1.5 // metres from the camera; closer drops would be large blobs
const FAR = 11
const LAYERS = 4 // by distance; the drops of a layer are drawn in one go
const FULL_SCREEN = 1_500_000 // CSS pixels that get all drops; smaller screens get fewer

interface Kind {
  count: number
  /** Metres per second */
  fall: number
  /** Share of the wind it moves along with */
  drift: number
  /** Seconds of movement seen as a streak */
  streak: number
  /** Metres */
  width: number
  opacity: number
  /** Metres per second from side to side */
  sway: number
}

const RAIN: Kind = { count: 3000, fall: 9, drift: 0.35, streak: 0.035, width: 0.004, opacity: 0.42, sway: 0 }
const SNOW: Kind = { count: 3600, fall: 1.3, drift: 0.3, streak: 0, width: 0.02, opacity: 0.85, sway: 0.5 }

export type Precipitation = ReturnType<typeof createPrecipitation>

export function createPrecipitation(map: Map, lighting: Lighting) {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
  canvas.setAttribute('aria-hidden', 'true')
  map.getCanvasContainer().append(canvas)
  const context = canvas.getContext('2d')!

  const rain = createDrops(RAIN)
  const snow = createDrops(SNOW)
  let conditions = NO_WEATHER
  let wind = { east: 0, north: 0 }
  let frame = 0
  let lastTime = 0
  let time = 0 // seconds

  function draw(now: number) {
    frame = 0
    const still = prefersReducedMotion()
    const elapsed = Math.min(now - lastTime, MAX_FRAME_MS)
    lastTime = now
    const step = still ? 1 : elapsed / SEASON_CHANGE_MS
    rain.approach(conditions.rain, step)
    snow.approach(conditions.snowfall, step)

    const { clientWidth: width, clientHeight: height } = canvas
    const ratio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO)
    const [pixelWidth, pixelHeight] = [Math.round(width * ratio), Math.round(height * ratio)]
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth
      canvas.height = pixelHeight
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, width, height)
    if (rain.amount === 0 && snow.amount === 0) return

    const seconds = still ? 0 : elapsed / 1000
    time += seconds
    const toCamera = cameraAxes(map)
    const tall = Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360)
    const view = { width, height, tall, wide: (tall * width) / height }
    // White by day; at night only as bright as the street.
    const light = lighting.light.colour.map((c) => Math.round(255 * Math.min(1, 0.2 + c)))
    context.strokeStyle = `rgb(${light.join(',')})`
    for (const drops of [rain, snow]) {
      const { fall, drift } = drops.kind
      drops.draw(context, view, toCamera(wind.east * drift, wind.north * drift, -fall), seconds, time)
    }
    if (!still) frame = requestAnimationFrame(draw)
  }

  function start() {
    if (frame) return
    lastTime = performance.now()
    frame = requestAnimationFrame(draw)
  }

  // Without animation the drops hang still, but must fit the screen.
  map.on('resize', start)

  return {
    change(next: Conditions) {
      conditions = next
      const to = ((next.windFrom + 180) * Math.PI) / 180
      wind = { east: next.wind * Math.sin(to), north: next.wind * Math.cos(to) }
      if (next.rain > 0 || next.snowfall > 0 || rain.amount > 0 || snow.amount > 0) start()
    },
    remove() {
      cancelAnimationFrame(frame)
      map.off('resize', start)
      canvas.remove()
    },
  }
}

type Vector = [right: number, up: number, away: number]

/** Turns a direction (east, north, up) into one as the camera sees it, so that from above rain falls away from you. */
function cameraAxes(map: Map) {
  const bearing = (map.getBearing() * Math.PI) / 180
  const pitch = (map.getPitch() * Math.PI) / 180
  return (east: number, north: number, up: number): Vector => {
    const ahead = east * Math.sin(bearing) + north * Math.cos(bearing)
    return [
      east * Math.cos(bearing) - north * Math.sin(bearing),
      ahead * Math.cos(pitch) + up * Math.sin(pitch),
      ahead * Math.sin(pitch) - up * Math.cos(pitch),
    ]
  }
}

interface View {
  width: number
  height: number
  /** Half the height and width of what is seen at a distance of 1 */
  tall: number
  wide: number
}

function createDrops(kind: Kind) {
  // The drops fill a box in front of the camera, as wide as the view at its far end, and come back in
  // on the other side. A third of them is in view. Places run from -1 to 1 across, and 0 to 1 away.
  const places = new Float32Array(kind.count * 3)
  for (let i = 0; i < places.length; i += 3) {
    places[i] = Math.random() * 2 - 1
    places[i + 1] = Math.random() * 2 - 1
    places[i + 2] = Math.random()
  }

  return {
    kind,
    /** From 0 (dry) to 1 */
    amount: 0,

    approach(target: number, step: number) {
      const change = target - this.amount
      this.amount = Math.abs(change) <= step ? target : this.amount + Math.sign(change) * step
    },

    draw(context: CanvasRenderingContext2D, view: View, [right, up, away]: Vector, seconds: number, time: number) {
      const { width, height, tall, wide } = view
      const share = Math.min(1, (width * height) / FULL_SCREEN)
      const count = Math.round(kind.count * this.amount * share)
      if (count === 0) return
      const paths = Array.from({ length: LAYERS }, () => new Path2D())
      const screenX = (x: number, depth: number) => ((x / (depth * wide)) * 0.5 + 0.5) * width
      const screenY = (y: number, depth: number) => (0.5 - (y / (depth * tall)) * 0.5) * height

      for (let i = 0; i < count; i++) {
        const at = i * 3
        const sway = kind.sway * Math.sin(time * 1.3 + i)
        places[at] = wrap(places[at] + ((right + sway) * seconds) / (FAR * wide), -1, 1)
        places[at + 1] = wrap(places[at + 1] + (up * seconds) / (FAR * tall), -1, 1)
        places[at + 2] = wrap(places[at + 2] + (away * seconds) / FAR, 0, 1)

        const x = places[at] * FAR * wide
        const y = places[at + 1] * FAR * tall
        const depth = places[at + 2] * FAR
        const isSeen = depth > NEAR && Math.abs(x) < depth * wide * 1.1 && Math.abs(y) < depth * tall * 1.1
        if (!isSeen) continue
        const path = paths[Math.min(LAYERS - 1, Math.floor(((depth - NEAR) / (FAR - NEAR)) * LAYERS))]
        const before = Math.max(depth - away * kind.streak, NEAR / 2)
        path.moveTo(screenX(x - right * kind.streak, before), screenY(y - up * kind.streak, before))
        path.lineTo(screenX(x, depth), screenY(y, depth)) // for snow the same point, which the round ends make a dot
      }

      context.lineCap = 'round'
      paths.forEach((path, layer) => {
        const depth = NEAR + ((layer + 0.5) / LAYERS) * (FAR - NEAR)
        context.lineWidth = Math.max(0.8, (kind.width * height) / (2 * tall * depth))
        context.globalAlpha = kind.opacity * (1 - 0.15 * layer)
        context.stroke(path)
      })
      context.globalAlpha = 1
    },
  }
}

function wrap(value: number, low: number, high: number) {
  const size = high - low
  return low + ((((value - low) % size) + size) % size)
}
