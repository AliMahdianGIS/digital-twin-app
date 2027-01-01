import type { SurfaceName } from '../../data/surfaces'

// From the (Dutch) properties of the BGT, the national large-scale map, to the surfaces we draw.

type Properties = Record<string, number | string | boolean>

const SHRUBS = ['bosplantsoen', 'heesters', 'struikrozen', 'planten', 'bodembedekkers']
const WOODS = ['struiken', 'loofbos', 'gemengd bos', 'naaldbos', 'houtwal']

/** The surface of a polygon, or undefined when it is not part of the ground. */
export function surfaceOf(layer: string, properties: Properties): SurfaceName | undefined {
  const { functie: use, fysiek_voorkomen: cover, plus_fysiek_voorkomen: detail, type } = properties
  switch (layer) {
    case 'wegdeel':
      return roadSurface(String(use), cover, detail)
    case 'ondersteunendwegdeel': // verges and traffic islands
      return cover === 'groenvoorziening' || cover === 'onverhard' ? 'grass' : paved(cover)
    case 'onbegroeidterreindeel':
      return cover === 'erf' ? 'yard' : paved(cover)
    case 'begroeidterreindeel':
      return SHRUBS.includes(String(detail)) || WOODS.includes(String(cover)) ? 'shrubs' : 'grass'
    case 'waterdeel':
      return 'water'
    case 'ondersteunendwaterdeel': // banks
      return 'grass'
    case 'overbruggingsdeel':
      return 'deck'
    case 'kunstwerkdeel':
      return type === 'steiger' ? 'wood' : type === 'perron' ? 'paving' : undefined
    case 'scheiding':
      return type === 'kademuur' || type === 'muur' ? 'stone' : undefined
  }
}

function roadSurface(use: string, cover: unknown, detail: unknown): SurfaceName {
  if (use === 'spoorbaan') return 'ballast'
  if (use === 'OV-baan') return 'tramway'
  if (cover === 'half verhard' || cover === 'onverhard') return paved(cover)
  const isClosed = cover === 'gesloten verharding' // asphalt or concrete, not loose stones
  if (use === 'fietspad') return isClosed ? 'cyclePath' : 'cycleTiles'
  if (use === 'parkeervlak') return isClosed ? 'asphalt' : 'parking'
  if (use.startsWith('voet') || use === 'inrit') {
    return detail === 'gebakken klinkers' ? 'brick' : paved(cover)
  }
  return isClosed ? 'asphalt' : 'brick'
}

function paved(cover: unknown): SurfaceName {
  switch (cover) {
    case 'gesloten verharding':
      return 'path'
    case 'half verhard':
      return 'gravel'
    case 'onverhard':
      return 'earth'
    case 'zand':
      return 'sand'
    default:
      return 'paving'
  }
}
