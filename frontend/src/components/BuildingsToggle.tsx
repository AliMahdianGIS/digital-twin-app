import useMapStore from '../store'
import ToggleButton from './ToggleButton'

const BuildingsToggle = () => {
  const buildingsVisible = useMapStore((s) => s.buildingsVisible)
  const setBuildingsVisible = useMapStore((s) => s.setBuildingsVisible)

  return (
    <ToggleButton pressed={buildingsVisible} onClick={() => setBuildingsVisible(!buildingsVisible)}>
      Buildings
    </ToggleButton>
  )
}

export default BuildingsToggle
