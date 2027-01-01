import DayTimeSwitch from '../components/DayTimeSwitch'
import LayerToggles from '../components/LayerToggles'
import MapStyleSwitch from '../components/MapStyleSwitch'
import MapView from '../components/MapView'
import SeasonSwitch from '../components/SeasonSwitch'
import WavesControl from '../components/WavesControl'
import WeatherSwitch from '../components/WeatherSwitch'

const HomePage = () => (
  <>
    <MapView />
    <div className="absolute top-3 right-3 flex flex-wrap justify-end gap-2 font-sans text-[13px] leading-none">
      <DayTimeSwitch />
      <WeatherSwitch />
      <SeasonSwitch />
      <LayerToggles />
      <WavesControl />
      <MapStyleSwitch />
    </div>
  </>
)

export default HomePage
