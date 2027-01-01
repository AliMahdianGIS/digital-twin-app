import type { GroundReply, GroundRequest, PatternsMessage } from './groundWorker'
import type { GroundMesh } from './readGround'

// Downloads BGT tiles and has a worker turn them into meshes, so the map keeps moving.

/** PDOK has these tiles at one zoom level only. */
export const GROUND_ZOOM = 17
const MAX_DOWNLOADS = 6 // the files are small, so most of the time is waiting for the server
const RETRY_MS = 20_000

export interface GroundTile {
  key: string
  x: number
  y: number
}

/**
 * @param metres the width of a tile
 * @param onPatterns called once, with the textures of the ground
 * @param onChange called when there is something new to draw or to ask for
 */
export function createGroundLoader(
  metres: number,
  onPatterns: (pixels: Uint8Array) => void,
  onChange: () => void,
) {
  const busy = new Map<string, AbortController>()
  const failed = new Map<string, ReturnType<typeof setTimeout>>() // left alone until their retry
  const ready = new Map<string, GroundMesh | null>()
  const replies = new Map<number, (reply: GroundReply) => void>()
  let requests = 0
  let queue: GroundTile[] = []

  const worker = new Worker(new URL('./groundWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }: MessageEvent<GroundReply | PatternsMessage>) => {
    if ('patterns' in data) {
      onPatterns(data.patterns)
      return
    }
    replies.get(data.id)?.(data)
    replies.delete(data.id)
  }

  function readInWorker(file: ArrayBuffer) {
    return new Promise<GroundMesh>((resolve, reject) => {
      const id = requests++
      replies.set(id, (reply) => ('mesh' in reply ? resolve(reply.mesh) : reject(new Error(reply.error))))
      worker.postMessage({ id, file, metres } satisfies GroundRequest, [file])
    })
  }

  async function load({ key, x, y }: GroundTile) {
    const cancel = new AbortController()
    busy.set(key, cancel)
    try {
      const response = await fetch(
        `https://api.pdok.nl/lv/bgt/ogc/v1/tiles/WebMercatorQuad/${GROUND_ZOOM}/${y}/${x}?f=mvt`,
        { signal: cancel.signal },
      )
      const isEmpty = response.status === 404 || response.status === 204
      if (!response.ok && !isEmpty) throw new Error(`PDOK answered ${response.status}`)
      const mesh = isEmpty ? null : await readInWorker(await response.arrayBuffer())
      if (!cancel.signal.aborted) ready.set(key, mesh)
    } catch (error) {
      if (cancel.signal.aborted) return
      console.error(`Ground tile ${key} could not be loaded:`, error)
      const retry = setTimeout(() => {
        failed.delete(key)
        onChange()
      }, RETRY_MS)
      failed.set(key, retry)
    } finally {
      // After a cancel, the same tile may already be loading again.
      if (busy.get(key) === cancel) busy.delete(key)
      if (!cancel.signal.aborted) {
        loadNext() // without waiting for the map to draw a frame
        onChange()
      }
    }
  }

  function loadNext() {
    for (const tile of queue) {
      if (busy.size >= MAX_DOWNLOADS) break
      if (!busy.has(tile.key) && !failed.has(tile.key) && !ready.has(tile.key)) void load(tile)
    }
  }

  return {
    /** Loads these tiles, first ones first, and cancels those no longer asked for. */
    request(wanted: GroundTile[]) {
      const keys = new Set(wanted.map(({ key }) => key))
      for (const [key, cancel] of busy) {
        if (keys.has(key)) continue
        cancel.abort()
        busy.delete(key)
      }
      for (const key of ready.keys()) if (!keys.has(key)) ready.delete(key)
      queue = wanted
      loadNext()
    },

    /** The next finished tile, handed out once; its mesh is null where the BGT has nothing. */
    takeReady() {
      const [next] = ready
      if (next) ready.delete(next[0])
      return next
    },

    dispose() {
      queue = []
      for (const cancel of busy.values()) cancel.abort()
      for (const retry of failed.values()) clearTimeout(retry)
      worker.terminate()
    },
  }
}
