import { useState } from 'react'
import waveSettings, { waveNames } from '../data/waves'
import useMapStore from '../store'
import ButtonGroup from './ButtonGroup'
import ToggleButton from './ToggleButton'

/** A button that opens sliders for the waves. Water is part of the streets layer, so it only shows with that. */
const WavesControl = () => {
  const [isOpen, setOpen] = useState(false)
  const isShown = useMapStore((s) => s.mode === 'realistic' && s.groundVisible)
  const waves = useMapStore((s) => s.waves)
  const setWaves = useMapStore((s) => s.setWaves)
  const resetWaves = useMapStore((s) => s.resetWaves)
  if (!isShown) return null

  return (
    <>
      <ButtonGroup label="Water">
        <ToggleButton pressed={isOpen} onClick={() => setOpen(!isOpen)}>
          Waves
        </ToggleButton>
      </ButtonGroup>
      {isOpen && (
        <div
          className="absolute top-full right-0 mt-2 flex w-60 flex-col gap-3 rounded-lg bg-white/90 p-3 text-[#333] shadow-[0_1px_4px_rgb(0_0_0/0.25)]"
          role="group"
          aria-label="Wave settings"
        >
          {waveNames.map((name) => {
            const { label, min, max, step, format } = waveSettings[name]
            const text = format(waves[name])
            return (
              <label key={name} className="flex flex-col gap-1.5">
                <span className="flex justify-between">
                  {label}
                  <span aria-hidden="true">{text}</span>
                </span>
                <input
                  type="range"
                  className="w-full cursor-pointer accent-[#222]"
                  aria-label={label}
                  aria-valuetext={text}
                  min={min}
                  max={max}
                  step={step}
                  value={waves[name]}
                  onChange={(event) => setWaves({ [name]: event.target.valueAsNumber })}
                />
              </label>
            )
          })}
          <p className="leading-snug text-[#666]">Zoom in on a canal to see the waves.</p>
          <button className="h-7 cursor-pointer rounded-md bg-black/10 px-3" onClick={resetWaves}>
            Reset
          </button>
        </div>
      )}
    </>
  )
}

export default WavesControl
