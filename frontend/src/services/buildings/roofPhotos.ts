import { AERIAL_TILES } from '../../data/mapStyles'
import { isSmallScreen } from '../screen'
import { resetPixelStore } from '../webgl'

// The aerial photo, from which the roofs take their colours. Each layer of one texture holds one zoom level: a square of
// photo tiles around the map centre. A tile always has the same place in its layer (its number
// modulo the size of the square), so moving the map only replaces the tiles that change.
// These are the files the ground uses too, so most come from the browser's cache.

export const PHOTO_MIN_ZOOM = 15
const PHOTO_MAX_ZOOM = 19
export const PHOTO_LEVELS = PHOTO_MAX_ZOOM - PHOTO_MIN_ZOOM + 1
/** Tiles along each side of the square. */
export const PHOTO_SPAN = isSmallScreen() ? 4 : 8
export const PHOTO_PIXELS = 256 // per tile
const MAX_DOWNLOADS = 8
const MAX_UPLOADS = 12 // per frame

interface Slot {
  level: number
  x: number
  y: number
  cancel?: AbortController // set once the download has started
  filled: boolean
}

export type RoofPhotos = ReturnType<typeof createRoofPhotos>

/** @param onChange called when a photo has arrived and can be drawn */
export function createRoofPhotos(gl: WebGL2RenderingContext, onChange: () => void) {
  const size = PHOTO_SPAN * PHOTO_PIXELS
  const target = gl.TEXTURE_2D_ARRAY
  const texture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(target, texture)
  gl.texStorage3D(target, 1, gl.RGBA8, size, size, PHOTO_LEVELS) // starts transparent: no photo
  // No mipmaps: the zoom levels of the photo do that work.
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR)

  const noPhoto = new Uint8Array(PHOTO_PIXELS * PHOTO_PIXELS * 4)
  const slots: (Slot | undefined)[][] = Array.from({ length: PHOTO_LEVELS }, () => [])
  /** First tile of the square per level, x and y. */
  const starts = new Array<number>(PHOTO_LEVELS * 2).fill(0)
  const ready: { slot: Slot; picture: ImageBitmap }[] = []
  let downloads = 0

  const place = (tile: number) => tile % PHOTO_SPAN
  const isCurrent = (slot: Slot) => slots[slot.level][slotNumber(slot)] === slot
  const slotNumber = ({ x, y }: Slot) => place(y) * PHOTO_SPAN + place(x)

  function upload({ level, x, y }: Slot, source: ImageBitmap | Uint8Array) {
    const at = [0, place(x) * PHOTO_PIXELS, place(y) * PHOTO_PIXELS, level, PHOTO_PIXELS, PHOTO_PIXELS, 1] as const
    if (source instanceof Uint8Array) gl.texSubImage3D(target, ...at, gl.RGBA, gl.UNSIGNED_BYTE, source)
    else gl.texSubImage3D(target, ...at, gl.RGBA, gl.UNSIGNED_BYTE, source)
  }

  async function load(slot: Slot) {
    const cancel = (slot.cancel = new AbortController())
    downloads++
    try {
      const url = AERIAL_TILES.replace('{z}', String(PHOTO_MIN_ZOOM + slot.level))
        .replace('{x}', String(slot.x))
        .replace('{y}', String(slot.y))
      const response = await fetch(url, { signal: cancel.signal })
      if (!response.ok) throw new Error(`PDOK answered ${response.status}`)
      const picture = await createImageBitmap(await response.blob())
      if (isCurrent(slot)) ready.push({ slot, picture })
      else picture.close()
    } catch {
      // Without this tile, the roofs show a coarser photo.
    } finally {
      downloads--
      if (!cancel.signal.aborted) onChange()
    }
  }

  return {
    texture,
    starts,

    /** Call while drawing: moves the squares to the centre (web mercator 0..1) and adds new photos. */
    update(centreX: number, centreY: number, zoom: number) {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(target, texture)
      resetPixelStore(gl)

      // Photo tiles are 256 pixels wide and the map counts in tiles of 512, so one level more.
      const finest = Math.ceil(zoom + 1 + Math.log2(devicePixelRatio)) - PHOTO_MIN_ZOOM
      const waiting: { slot: Slot; distance: number }[] = []
      for (let level = 0; level <= Math.min(Math.max(finest, 0), PHOTO_LEVELS - 1); level++) {
        const tiles = 2 ** (PHOTO_MIN_ZOOM + level)
        const startX = Math.round(centreX * tiles - PHOTO_SPAN / 2)
        const startY = Math.round(centreY * tiles - PHOTO_SPAN / 2)
        starts[level * 2] = startX
        starts[level * 2 + 1] = startY
        for (let i = 0; i < PHOTO_SPAN * PHOTO_SPAN; i++) {
          const x = startX + (i % PHOTO_SPAN)
          const y = startY + Math.floor(i / PHOTO_SPAN)
          const number = place(y) * PHOTO_SPAN + place(x)
          let slot = slots[level][number]
          if (!slot || slot.x !== x || slot.y !== y) {
            const old = slot
            old?.cancel?.abort()
            slot = { level, x, y, filled: false }
            slots[level][number] = slot
            if (old?.filled) upload(slot, noPhoto)
          }
          if (!slot.cancel) {
            const distance = Math.hypot(x + 0.5 - centreX * tiles, y + 0.5 - centreY * tiles)
            waiting.push({ slot, distance })
          }
        }
      }
      waiting.sort((a, b) => a.distance - b.distance)
      for (const { slot } of waiting.slice(0, Math.max(0, MAX_DOWNLOADS - downloads))) void load(slot)

      for (const { slot, picture } of ready.splice(0, MAX_UPLOADS)) {
        if (isCurrent(slot)) {
          upload(slot, picture)
          slot.filled = true
        }
        picture.close()
      }
      if (ready.length) onChange()
    },

    dispose() {
      for (const slot of slots.flat()) slot?.cancel?.abort()
      for (const { picture } of ready) picture.close()
      gl.deleteTexture(texture)
    },
  }
}
