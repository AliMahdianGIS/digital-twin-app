import weathers, { type Weather } from '../data/weather'
import useLiveWeather from '../hooks/useLiveWeather'
import useMapStore from '../store'
import ButtonGroup from './ButtonGroup'
import ToggleButton from './ToggleButton'

/** The simple map has no weather, so the buttons only show in the realistic view. */
const WeatherSwitch = () => {
  const mode = useMapStore((s) => s.mode)
  const weather = useMapStore((s) => s.weather)
  const setWeather = useMapStore((s) => s.setWeather)
  const { data, isError } = useLiveWeather()

  if (mode !== 'realistic') return null

  const isLive = weather === 'live'
  const live = isLive ? data : undefined

  return (
    <ButtonGroup label="Weather">
      <ToggleButton pressed={isLive} onClick={() => setWeather('live')}>
        Live
        {live && (
          <>
            <span>{Math.round(live.temperature)}°</span>
            <span className="sr-only">, now {weathers[live.name].label.toLowerCase()}</span>
          </>
        )}
        {isLive && !live && isError && <span>unavailable</span>}
      </ToggleButton>
      {(Object.keys(weathers) as Weather[]).map((name) => (
        <ToggleButton
          key={name}
          pressed={weather === name}
          highlighted={live?.name === name}
          onClick={() => setWeather(name)}
        >
          {weathers[name].label}
        </ToggleButton>
      ))}
      <ToggleButton pressed={weather === 'off'} onClick={() => setWeather('off')}>
        Off
      </ToggleButton>
    </ButtonGroup>
  )
}

export default WeatherSwitch
