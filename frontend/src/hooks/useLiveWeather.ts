import { useQuery } from '@tanstack/react-query'
import { fetchLiveWeather } from '../services/weather'
import useMapStore from '../store'

const REFRESH_MS = 15 * 60_000 // the source has a new value this often

/** The weather in Amsterdam now, only asked for when it shows. */
const useLiveWeather = () => {
  const enabled = useMapStore((s) => s.mode === 'realistic' && s.weather === 'live')
  return useQuery({
    queryKey: ['weather'],
    queryFn: ({ signal }) => fetchLiveWeather(signal),
    enabled,
    staleTime: REFRESH_MS,
    refetchInterval: REFRESH_MS,
  })
}

export default useLiveWeather
