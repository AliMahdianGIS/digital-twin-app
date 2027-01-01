import dayTimes, { type DayTime } from '../data/daylight'
import { dayTimeAt } from '../services/daylight'
import useMapStore from '../store'
import ButtonGroup from './ButtonGroup'
import ToggleButton from './ToggleButton'

/** The simple map has no light of its own, so the buttons only show in the realistic view. */
const DayTimeSwitch = () => {
  const mode = useMapStore((s) => s.mode)
  const dayTime = useMapStore((s) => s.dayTime)
  const setDayTime = useMapStore((s) => s.setDayTime)

  if (mode !== 'realistic') return null

  const isLive = dayTime === 'live'
  const liveDayTime = dayTimeAt()

  return (
    <ButtonGroup label="Time of day">
      <ToggleButton pressed={isLive} onClick={() => setDayTime('live')}>
        Live
        <span className="sr-only">, now {dayTimes[liveDayTime].label.toLowerCase()}</span>
      </ToggleButton>
      {(Object.keys(dayTimes) as DayTime[]).map((name) => (
        <ToggleButton
          key={name}
          pressed={dayTime === name}
          highlighted={isLive && name === liveDayTime}
          onClick={() => setDayTime(name)}
        >
          {dayTimes[name].label}
        </ToggleButton>
      ))}
    </ButtonGroup>
  )
}

export default DayTimeSwitch
