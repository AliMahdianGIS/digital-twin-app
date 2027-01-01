import { drawGroundPatterns } from './groundPatterns'
import { type GroundMesh, readGround } from './readGround'

export interface GroundRequest {
  id: number
  file: ArrayBuffer
  metres: number
}

export type GroundReply = { id: number } & ({ mesh: GroundMesh } | { error: string })

/** Sent once, when the worker starts. */
export interface PatternsMessage {
  patterns: Uint8Array
}

const patterns = drawGroundPatterns()
self.postMessage({ patterns } satisfies PatternsMessage, { transfer: [patterns.buffer] })

self.onmessage = ({ data: { id, file, metres } }: MessageEvent<GroundRequest>) => {
  try {
    const mesh = readGround(file, metres)
    self.postMessage({ id, mesh } satisfies GroundReply, {
      transfer: [mesh.vertices, mesh.indices.buffer, mesh.lamps.buffer],
    })
  } catch (error) {
    self.postMessage({ id, error: String(error) } satisfies GroundReply)
  }
}
