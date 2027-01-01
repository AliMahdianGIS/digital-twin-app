import useMapStore from '../store'
import ToggleButton from './ToggleButton'

const TreesToggle = () => {
  const treesVisible = useMapStore((s) => s.treesVisible)
  const setTreesVisible = useMapStore((s) => s.setTreesVisible)

  return (
    <ToggleButton pressed={treesVisible} onClick={() => setTreesVisible(!treesVisible)}>
      Trees
    </ToggleButton>
  )
}

export default TreesToggle
