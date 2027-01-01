/** What the weather does, apart from the time of day. All from 0 to 1 unless noted. */
export interface Conditions {
  /** Share of the sky that is covered */
  clouds: number
  rain: number
  /** Snow that is falling */
  snowfall: number
  /** Snow that lies on the ground, roofs and trees */
  snow: number
  fog: number
  /** Metres per second */
  wind: number
  /** Degrees on the compass where the wind comes from */
  windFrom: number
}

export type Weather = 'sunny' | 'cloudy' | 'rain' | 'snow' | 'fog'
/** 'live' is the weather in Amsterdam now, 'off' a plain clear sky. */
export type WeatherChoice = 'live' | Weather | 'off'

export const NO_WEATHER: Conditions = {
  clouds: 0, rain: 0, snowfall: 0, snow: 0, fog: 0, wind: 0, windFrom: 225,
}

const weathers: Record<Weather, { label: string; conditions: Conditions }> = {
  sunny: { label: 'Sunny', conditions: { ...NO_WEATHER, clouds: 0.3, wind: 3 } },
  cloudy: { label: 'Cloudy', conditions: { ...NO_WEATHER, clouds: 1, wind: 5 } },
  rain: { label: 'Rain', conditions: { ...NO_WEATHER, clouds: 1, rain: 0.8, wind: 7 } },
  snow: { label: 'Snow', conditions: { ...NO_WEATHER, clouds: 0.95, snowfall: 0.8, snow: 1, wind: 3 } },
  fog: { label: 'Fog', conditions: { ...NO_WEATHER, clouds: 0.9, fog: 1, wind: 1 } },
}

export default weathers
