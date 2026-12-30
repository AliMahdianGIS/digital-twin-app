import { create } from 'zustand'
import type { MapMode } from './data/mapStyles'

const TREES_KEY = 'trees' // localStorage: 'off' hides the trees

interface MapStore {
  mode: MapMode
  treesVisible: boolean
  setMode: (mode: MapMode) => void
  setTreesVisible: (treesVisible: boolean) => void
}

const useMapStore = create<MapStore>((set) => ({
  mode: 'realistic',
  treesVisible: localStorage.getItem(TREES_KEY) !== 'off',
  setMode: (mode) => set({ mode }),
  setTreesVisible: (treesVisible) => {
    localStorage.setItem(TREES_KEY, treesVisible ? 'on' : 'off')
    set({ treesVisible })
  },
}))

export default useMapStore
