import useMapStore from '../store'
import ButtonGroup from './ButtonGroup'
import ToggleButton from './ToggleButton'

const MapStyleSwitch = () => {
  const mode = useMapStore((s) => s.mode)
  const setMode = useMapStore((s) => s.setMode)

  return (
    <ButtonGroup label="Map style">
      <ToggleButton pressed={mode === 'realistic'} onClick={() => setMode('realistic')}>
        Realistic
      </ToggleButton>
      <ToggleButton pressed={mode === 'simple'} onClick={() => setMode('simple')}>
        Simple
      </ToggleButton>
    </ButtonGroup>
  )
}

export default MapStyleSwitch
