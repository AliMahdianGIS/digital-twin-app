import { type BuildingMesh, readTile } from './readTile'

export interface TileRequest {
  id: number
  file: ArrayBuffer
  transform: number[]
}

export type TileReply = { id: number } & ({ mesh: BuildingMesh } | { error: string })

self.onmessage = async ({ data: { id, file, transform } }: MessageEvent<TileRequest>) => {
  try {
    const mesh = await readTile(file, transform)
    const reply: TileReply = { id, mesh }
    self.postMessage(reply, { transfer: [mesh.vertices, mesh.indices.buffer, mesh.faces.buffer] })
  } catch (error) {
    self.postMessage({ id, error: String(error) } satisfies TileReply)
  }
}
