import type { ReactNode } from 'react'

interface Props {
  label: string
  children: ReactNode
}

const ButtonGroup = ({ label, children }: Props) => (
  <div
    className="flex rounded-lg bg-white/90 p-[3px] shadow-[0_1px_4px_rgb(0_0_0/0.25)]"
    role="group"
    aria-label={label}
  >
    {children}
  </div>
)

export default ButtonGroup
