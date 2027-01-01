import useMapStore from '../store'
import ToggleButton from './ToggleButton'

const GroundToggle = () => {
  const groundVisible = useMapStore((s) => s.groundVisible)
  const setGroundVisible = useMapStore((s) => s.setGroundVisible)

  return (
    <ToggleButton pressed={groundVisible} onClick={() => setGroundVisible(!groundVisible)}>
      Streets
    </ToggleButton>
  )
}

export default GroundToggle
