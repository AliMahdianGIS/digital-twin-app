import useMapStore from '../store'
import ButtonGroup from './ButtonGroup'
import ToggleButton from './ToggleButton'

/** Trees belong to the realistic view, so the button only shows there. */
const TreesToggle = () => {
  const mode = useMapStore((s) => s.mode)
  const treesVisible = useMapStore((s) => s.treesVisible)
  const setTreesVisible = useMapStore((s) => s.setTreesVisible)

  if (mode !== 'realistic') return null

  return (
    <ButtonGroup label="Map layers">
      <ToggleButton pressed={treesVisible} onClick={() => setTreesVisible(!treesVisible)}>
        Trees
      </ToggleButton>
    </ButtonGroup>
  )
}

export default TreesToggle
