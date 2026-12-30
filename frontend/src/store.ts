import { create } from 'zustand'
import type { MapMode } from './data/mapStyles'
import seasons, { type SeasonChoice } from './data/seasons'

const TREES_KEY = 'trees' // localStorage: 'off' hides the trees
const SEASON_KEY = 'season' // localStorage: a season; anything else means live

function savedSeason(): SeasonChoice {
  const saved = localStorage.getItem(SEASON_KEY)
  return saved && Object.hasOwn(seasons, saved) ? (saved as SeasonChoice) : 'live'
}

interface MapStore {
  mode: MapMode
  treesVisible: boolean
  season: SeasonChoice
  setMode: (mode: MapMode) => void
  setTreesVisible: (treesVisible: boolean) => void
  setSeason: (season: SeasonChoice) => void
}

const useMapStore = create<MapStore>((set) => ({
  mode: 'realistic',
  treesVisible: localStorage.getItem(TREES_KEY) !== 'off',
  season: savedSeason(),
  setMode: (mode) => set({ mode }),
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
