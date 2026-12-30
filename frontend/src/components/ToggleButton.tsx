import type { ReactNode } from 'react'

interface Props {
  pressed: boolean
  /** Softly marks a button that is not pressed itself, but is what the pressed one leads to. */
  highlighted?: boolean
  onClick: () => void
  children: ReactNode
}

const ToggleButton = ({ pressed, highlighted = false, onClick, children }: Props) => (
  <button
    className={`flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-3 text-[#333] aria-pressed:bg-[#222] aria-pressed:text-white ${highlighted ? 'bg-black/10' : ''}`}
    aria-pressed={pressed}
    onClick={onClick}
  >
    {children}
  </button>
)

export default ToggleButton
