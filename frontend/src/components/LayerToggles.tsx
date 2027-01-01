import useMapStore from '../store'
import BuildingsToggle from './BuildingsToggle'
import ButtonGroup from './ButtonGroup'
import GroundToggle from './GroundToggle'
import TreesToggle from './TreesToggle'

/** These layers belong to the realistic view, so the buttons only show there. */
const LayerToggles = () => {
  const mode = useMapStore((s) => s.mode)

  if (mode !== 'realistic') return null

  return (
    <ButtonGroup label="Map layers">
      <GroundToggle />
      <BuildingsToggle />
      <TreesToggle />
    </ButtonGroup>
  )
}

export default LayerToggles
