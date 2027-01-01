import type { TileReply, TileRequest } from './buildingWorker'
import type { BuildingMesh } from './readTile'
import { type BuildingTile, fetchTileIndex } from './tileIndex'

// Downloads building tiles and has workers turn them into meshes, so the map keeps moving.

const MAX_DOWNLOADS = 2 // more would share the connection, and delay the nearest tile
const WORKERS = 2
const RETRY_MS = 20_000

export type TileLoader = ReturnType<typeof createTileLoader>

/** @param onChange called when there is something new to draw or to ask for */
export function createTileLoader(onChange: () => void) {
  const stopped = new AbortController()
  const busy = new Map<BuildingTile, AbortController>()
  const failed = new Set<BuildingTile>() // left alone until their retry
  const ready: { tile: BuildingTile; mesh: BuildingMesh }[] = []
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const replies = new Map<number, (reply: TileReply) => void>()
  let requests = 0
  let tiles: BuildingTile[] = []

  const workers = Array.from({ length: WORKERS }, () => {
    const worker = new Worker(new URL('./buildingWorker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<TileReply>) => {
      replies.get(data.id)?.(data)
      replies.delete(data.id)
    }
    return worker
  })

  function readInWorker(file: ArrayBuffer, transform: number[]) {
    return new Promise<BuildingMesh>((resolve, reject) => {
      const id = requests++
      replies.set(id, (reply) => ('mesh' in reply ? resolve(reply.mesh) : reject(new Error(reply.error))))
      const request: TileRequest = { id, file, transform }
      workers[id % WORKERS].postMessage(request, [file])
    })
  }

  function later(action: () => void) {
    const timer = setTimeout(() => {
      timers.delete(timer)
      action()
    }, RETRY_MS)
    timers.add(timer)
  }

  async function loadIndex() {
    try {
      tiles = await fetchTileIndex(stopped.signal)
      onChange()
    } catch (error) {
      if (stopped.signal.aborted) return
      console.error('Buildings could not be found:', error)
      later(loadIndex)
    }
  }

  async function load(tile: BuildingTile) {
    const cancel = new AbortController()
    busy.set(tile, cancel)
    try {
      const response = await fetch(tile.url, { signal: cancel.signal })
      if (!response.ok) throw new Error(`3DBAG answered ${response.status} for ${tile.url}`)
      const mesh = await readInWorker(await response.arrayBuffer(), tile.transform)
      if (!cancel.signal.aborted) ready.push({ tile, mesh })
    } catch (error) {
      if (cancel.signal.aborted) return
      console.error('Buildings could not be loaded:', error)
      failed.add(tile)
      later(() => {
        failed.delete(tile)
        onChange()
      })
    } finally {
      // After a cancel, the same tile may already be loading again.
      if (busy.get(tile) === cancel) busy.delete(tile)
      if (!stopped.signal.aborted) onChange()
    }
  }

  void loadIndex()

  return {
    /** Every tile of the map area; empty until the index has arrived. */
    get tiles() {
      return tiles
    },

    /** Loads these tiles, first ones first, and cancels those no longer asked for. */
    request(wanted: BuildingTile[]) {
      for (const [tile, cancel] of busy) {
        if (wanted.includes(tile)) continue
        cancel.abort()
        busy.delete(tile)
      }
      for (const tile of wanted) {
        if (busy.size >= MAX_DOWNLOADS) break
        const isWaiting = ready.some((loaded) => loaded.tile === tile)
        if (!busy.has(tile) && !failed.has(tile) && !isWaiting) void load(tile)
      }
    },

    /** The next finished mesh, handed out once. */
    takeReady: () => ready.shift(),

    dispose() {
      stopped.abort()
      for (const cancel of busy.values()) cancel.abort()
      for (const timer of timers) clearTimeout(timer)
      for (const worker of workers) worker.terminate()
    },
  }
}
