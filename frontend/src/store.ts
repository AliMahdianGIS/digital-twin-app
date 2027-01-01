import { create } from 'zustand'
import type { MapMode } from './data/mapStyles'
import seasons, { type SeasonChoice } from './data/seasons'

const GROUND_KEY = 'ground' // localStorage: 'off' shows the aerial photo instead
const BUILDINGS_KEY = 'buildings' // localStorage: 'off' hides the buildings
const TREES_KEY = 'trees' // localStorage: 'off' hides the trees
const SEASON_KEY = 'season' // localStorage: a season; anything else means live

function savedSeason(): SeasonChoice {
  const saved = localStorage.getItem(SEASON_KEY)
  return saved && Object.hasOwn(seasons, saved) ? (saved as SeasonChoice) : 'live'
}

interface MapStore {
  mode: MapMode
  groundVisible: boolean
  buildingsVisible: boolean
  treesVisible: boolean
  season: SeasonChoice
  setMode: (mode: MapMode) => void
  setGroundVisible: (groundVisible: boolean) => void
  setBuildingsVisible: (buildingsVisible: boolean) => void
  setTreesVisible: (treesVisible: boolean) => void
  setSeason: (season: SeasonChoice) => void
}

const useMapStore = create<MapStore>((set) => ({
  mode: 'realistic',
  groundVisible: localStorage.getItem(GROUND_KEY) !== 'off',
  buildingsVisible: localStorage.getItem(BUILDINGS_KEY) !== 'off',
  treesVisible: localStorage.getItem(TREES_KEY) !== 'off',
  season: savedSeason(),
  setMode: (mode) => set({ mode }),
  setGroundVisible: (groundVisible) => {
    localStorage.setItem(GROUND_KEY, groundVisible ? 'on' : 'off')
    set({ groundVisible })
  },
  setBuildingsVisible: (buildingsVisible) => {
    localStorage.setItem(BUILDINGS_KEY, buildingsVisible ? 'on' : 'off')
    set({ buildingsVisible })
  },
  setTreesVisible: (treesVisible) => {
    localStorage.setItem(TREES_KEY, treesVisible ? 'on' : 'off')
    set({ treesVisible })
  },
  setSeason: (season) => {
    localStorage.setItem(SEASON_KEY, season)
    set({ season })
  },
}))

export default useMapStore
