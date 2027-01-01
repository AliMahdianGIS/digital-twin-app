import { create } from 'zustand'
import dayTimes, { type DayTimeChoice } from './data/daylight'
import type { MapMode } from './data/mapStyles'
import seasons, { type SeasonChoice } from './data/seasons'
import { defaultWaves, toWaves, type Waves } from './data/waves'
import weathers, { type WeatherChoice } from './data/weather'

const GROUND_KEY = 'ground' // localStorage: 'off' shows the aerial photo instead
const BUILDINGS_KEY = 'buildings' // localStorage: 'off' hides the buildings
const TREES_KEY = 'trees' // localStorage: 'off' hides the trees
const SEASON_KEY = 'season' // localStorage: a season; anything else means live
const DAY_TIME_KEY = 'dayTime' // localStorage: a time of day; anything else means live
const WEATHER_KEY = 'weather' // localStorage: a kind of weather or 'off'; anything else means live
const WAVES_KEY = 'waves' // localStorage: Waves as JSON

function savedSeason(): SeasonChoice {
  const saved = localStorage.getItem(SEASON_KEY)
  return saved && Object.hasOwn(seasons, saved) ? (saved as SeasonChoice) : 'live'
}

function savedDayTime(): DayTimeChoice {
  const saved = localStorage.getItem(DAY_TIME_KEY)
  return saved && Object.hasOwn(dayTimes, saved) ? (saved as DayTimeChoice) : 'live'
}

function savedWeather(): WeatherChoice {
  const saved = localStorage.getItem(WEATHER_KEY)
  return saved && (saved === 'off' || Object.hasOwn(weathers, saved)) ? (saved as WeatherChoice) : 'live'
}

function savedWaves(): Waves {
  try {
    return toWaves(JSON.parse(localStorage.getItem(WAVES_KEY) ?? 'null'))
  } catch {
    return defaultWaves // not JSON
  }
}

interface MapStore {
  mode: MapMode
  groundVisible: boolean
  buildingsVisible: boolean
  treesVisible: boolean
  season: SeasonChoice
  dayTime: DayTimeChoice
  weather: WeatherChoice
  waves: Waves
  setMode: (mode: MapMode) => void
  setGroundVisible: (groundVisible: boolean) => void
  setBuildingsVisible: (buildingsVisible: boolean) => void
  setTreesVisible: (treesVisible: boolean) => void
  setSeason: (season: SeasonChoice) => void
  setDayTime: (dayTime: DayTimeChoice) => void
  setWeather: (weather: WeatherChoice) => void
  setWaves: (changes: Partial<Waves>) => void
  resetWaves: () => void
}

const useMapStore = create<MapStore>((set, get) => ({
  mode: 'realistic',
  groundVisible: localStorage.getItem(GROUND_KEY) !== 'off',
  buildingsVisible: localStorage.getItem(BUILDINGS_KEY) !== 'off',
  treesVisible: localStorage.getItem(TREES_KEY) !== 'off',
  season: savedSeason(),
  dayTime: savedDayTime(),
  weather: savedWeather(),
  waves: savedWaves(),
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
  setDayTime: (dayTime) => {
    localStorage.setItem(DAY_TIME_KEY, dayTime)
    set({ dayTime })
  },
  setWeather: (weather) => {
    localStorage.setItem(WEATHER_KEY, weather)
    set({ weather })
  },
  setWaves: (changes) => {
    const waves = { ...get().waves, ...changes }
    localStorage.setItem(WAVES_KEY, JSON.stringify(waves))
    set({ waves })
  },
  resetWaves: () => {
    localStorage.removeItem(WAVES_KEY)
    set({ waves: defaultWaves })
  },
}))

export default useMapStore
