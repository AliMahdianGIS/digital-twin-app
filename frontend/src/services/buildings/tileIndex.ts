import mapBounds from '../../data/mapBounds'
import { multiply } from './readTile'

// 3DBAG: every building in the Netherlands with its roof shape (level of detail 2.2), as 3D Tiles.
// A fixed version, so that files of two versions never mix; old versions stay available.
const TILESET_URL = 'https://data.3dbag.nl/v20261215/cesium3dtiles/lod22/tileset.json'

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const DEGREES = 180 / Math.PI

export interface BuildingTile {
  url: string
  /** west, north, width, height in web mercator 0..1 */
  area: Float64Array
  transform: number[]
}

interface TilesetNode {
  /** west, south, east, north in radians, then the lowest and highest point */
  boundingVolume: { region: number[] }
  transform?: number[]
  content?: { uri: string }
  children?: TilesetNode[]
}

/** All tiles of the map area, without the buildings themselves. */
export async function fetchTileIndex(signal: AbortSignal) {
  return collectTiles(TILESET_URL, IDENTITY, signal)
}

/** A tileset can refer to further tilesets, as 3DBAG does for each part of the country. */
async function collectTiles(url: string, parent: number[], signal: AbortSignal): Promise<BuildingTile[]> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`3DBAG answered ${response.status} for ${url}`)
  const { root } = (await response.json()) as { root: TilesetNode }
  const tiles: BuildingTile[] = []
  const nested: Promise<BuildingTile[]>[] = []

  const visit = (node: TilesetNode, above: number[]) => {
    const [west, south, east, north] = node.boundingVolume.region.map((angle) => angle * DEGREES)
    const [mapWest, mapSouth, mapEast, mapNorth] = mapBounds
    if (east < mapWest || west > mapEast || north < mapSouth || south > mapNorth) return
    const transform = node.transform ? multiply(above, node.transform) : above
    if (node.content) {
      const contentUrl = new URL(node.content.uri, url).href
      if (contentUrl.endsWith('.json')) nested.push(collectTiles(contentUrl, transform, signal))
      else tiles.push({ url: contentUrl, area: toArea(west, south, east, north), transform })
    }
    node.children?.forEach((child) => visit(child, transform))
  }
  visit(root, parent)
  return [...tiles, ...(await Promise.all(nested)).flat()]
}

function toArea(west: number, south: number, east: number, north: number) {
  const x = (longitude: number) => longitude / 360 + 0.5
  const y = (latitude: number) => 0.5 - Math.asinh(Math.tan(latitude / DEGREES)) / (2 * Math.PI)
  return new Float64Array([x(west), y(north), x(east) - x(west), y(south) - y(north)])
}
