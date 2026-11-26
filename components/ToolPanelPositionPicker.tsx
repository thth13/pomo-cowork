'use client'

import { useId, useEffect, useState } from 'react'
import { Menu, PanelBottom, PanelLeft, PanelRight, PanelTop } from 'lucide-react'
import { gardenCopy } from '@/lib/i18n/garden'
import type { ToolPanelPosition } from '@/hooks/useToolVisibility'
import { useI18n } from './I18nProvider'

const positions = [
  { id: 'left', icon: PanelLeft },
  { id: 'right', icon: PanelRight },
  { id: 'top', icon: PanelTop },
  { id: 'bottom', icon: PanelBottom },
] as const

export default function ToolPanelPositionPicker({ value, onChange, disabled }: {
  value: ToolPanelPosition
  onChange: (position: ToolPanelPosition) => void
  disabled?: boolean
}) {
  const name = useId()
  const [mobile, setMobile] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 719px)')
    const sync = () => setMobile(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  const selected = mobile && value === 'right' ? 'left' : value
  const { language } = useI18n()
  const copy = gardenCopy[language]
  return <fieldset className="tool-position-picker" disabled={disabled}>
    <legend>{copy.toolPanelPosition}</legend>
    <div>
      {positions.filter(({ id }) => !mobile || id !== 'right').map(({ id, icon: Icon }) => <label key={id}>
        <input type="radio" className="sr-only" name={name} checked={selected === id} onChange={() => onChange(id)} />
        <span className={id === 'left' ? 'tool-position-left' : undefined}>
          <Icon size={16} aria-hidden="true" />{copy.toolPositions[id]}
        </span>
        {id === 'left' && <span className="tool-position-menu"><Menu size={16} aria-hidden="true" />{copy.toolPositions.menu}</span>}
      </label>)}
    </div>
  </fieldset>
}
