import seasons, { type Season } from '../data/seasons'
import { resolveSeason } from '../services/season'
import useMapStore from '../store'
import ButtonGroup from './ButtonGroup'
import SeasonIcon from './SeasonIcon'
import ToggleButton from './ToggleButton'

/** Seasons change the trees and the aerial photo, so the buttons only show in the realistic view. */
const SeasonSwitch = () => {
  const mode = useMapStore((s) => s.mode)
  const season = useMapStore((s) => s.season)
  const setSeason = useMapStore((s) => s.setSeason)

  if (mode !== 'realistic') return null

  const isLive = season === 'live'
  const liveSeason = resolveSeason('live')

  return (
    <ButtonGroup label="Season">
      <ToggleButton pressed={isLive} onClick={() => setSeason('live')}>
        Live
        <span className="sr-only">, now {seasons[liveSeason].label.toLowerCase()}</span>
      </ToggleButton>
      {(Object.keys(seasons) as Season[]).map((name) => (
        <ToggleButton
          key={name}
          pressed={season === name}
          highlighted={isLive && name === liveSeason}
          onClick={() => setSeason(name)}
        >
          <SeasonIcon season={name} />
          {seasons[name].label}
        </ToggleButton>
      ))}
    </ButtonGroup>
  )
}

export default SeasonSwitch
