import LayerToggles from '../components/LayerToggles'
import MapStyleSwitch from '../components/MapStyleSwitch'
import MapView from '../components/MapView'
import SeasonSwitch from '../components/SeasonSwitch'

const HomePage = () => (
  <>
    <MapView />
    <div className="absolute top-3 right-3 flex flex-wrap justify-end gap-2 font-sans text-[13px] leading-none">
      <SeasonSwitch />
      <LayerToggles />
      <MapStyleSwitch />
    </div>
  </>
)

export default HomePage
