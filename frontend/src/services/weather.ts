import weathers, { type Conditions, NO_WEATHER, type Weather, type WeatherChoice } from '../data/weather'

// The weather in Amsterdam now, from Open-Meteo: free for non-commercial use, no key.

const URL =
  'https://api.open-meteo.com/v1/forecast?latitude=52.37&longitude=4.9&wind_speed_unit=ms' +
  '&current=temperature_2m,weather_code,cloud_cover,snow_depth,wind_speed_10m,wind_direction_10m'

const FULL_SNOW = 0.04 // metres of snow that cover everything

/** How hard it rains or snows, by WMO weather code. */
const RAIN: Record<number, number> = {
  51: 0.2, 53: 0.3, 55: 0.4, 56: 0.2, 57: 0.4, // drizzle
  61: 0.4, 63: 0.7, 65: 1, 66: 0.4, 67: 1,
  80: 0.4, 81: 0.7, 82: 1, 95: 0.9, 96: 1, 97: 1, 99: 1,
}
const SNOWFALL: Record<number, number> = { 71: 0.35, 73: 0.65, 75: 1, 77: 0.3, 85: 0.4, 86: 1 }

export interface LiveWeather {
  /** The button that looks most like it */
  name: Weather
  /** Degrees Celsius */
  temperature: number
  conditions: Conditions
}

interface Response {
  current: {
    temperature_2m: number
    weather_code: number
    cloud_cover: number
    snow_depth: number | null
    wind_speed_10m: number
    wind_direction_10m: number
  }
}

export async function fetchLiveWeather(signal?: AbortSignal): Promise<LiveWeather> {
  const response = await fetch(URL, { signal })
  if (!response.ok) throw new Error(`Weather answered ${response.status}`)
  const { current }: Response = await response.json()
  const code = current.weather_code
  const conditions: Conditions = {
    clouds: current.cloud_cover / 100,
    rain: RAIN[code] ?? 0,
    snowfall: SNOWFALL[code] ?? 0,
    snow: Math.min(1, (current.snow_depth ?? 0) / FULL_SNOW),
    fog: code === 45 || code === 48 ? 1 : 0,
    wind: current.wind_speed_10m,
    windFrom: current.wind_direction_10m,
  }
  return { name: nameOf(conditions), temperature: current.temperature_2m, conditions }
}

function nameOf({ snowfall, rain, fog, clouds }: Conditions): Weather {
  if (snowfall > 0) return 'snow'
  if (rain > 0) return 'rain'
  if (fog > 0) return 'fog'
  return clouds > 0.6 ? 'cloudy' : 'sunny'
}

/** The weather to draw for a choice made in the interface; none while the live weather is unknown. */
export function resolveWeather(choice: WeatherChoice, live: LiveWeather | undefined): Conditions {
  if (choice === 'live') return live?.conditions ?? NO_WEATHER
  return choice === 'off' ? NO_WEATHER : weathers[choice].conditions
}
