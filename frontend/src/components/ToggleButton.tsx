import type { ReactNode } from 'react'

interface Props {
  pressed: boolean
  onClick: () => void
  children: ReactNode
}

const ToggleButton = ({ pressed, onClick, children }: Props) => (
  <button
    className="cursor-pointer rounded-md px-3 py-[7px] text-[#333] aria-pressed:bg-[#222] aria-pressed:text-white"
    aria-pressed={pressed}
    onClick={onClick}
  >
    {children}
  </button>
)

export default ToggleButton
