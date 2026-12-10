'use client'

import { useState } from 'react'
import { BarChart3 } from 'lucide-react'
import { FOCUS_WINDOW_HOURS, type StatisticsData } from '@/lib/statistics'
import SessionOverview from './SessionOverview'
import { timeLabel, useStatisticsCopy } from './shared'

function windowLabel(index: number) {
  return `${timeLabel(index * FOCUS_WINDOW_HOURS)}–${timeLabel((index + 1) * FOCUS_WINDOW_HOURS)}`
}

export default function FocusHero({ data }: { data: StatisticsData }) {
  const { copy, duration } = useStatisticsCopy()
  const [selected, setSelected] = useState<number | null>(null)
  const windows = data.summary.recentWindowMinutes
  const total = windows.reduce((sum, minutes) => sum + minutes, 0)
  const peak = Math.max(...windows)
  const active = selected ?? windows.indexOf(peak)
  const share = total ? Math.round(windows[active] / total * 100) : 0

  return <div className="insight-hero">
    <section className="insight-hero-main" aria-labelledby="focus-window-heading">
      <header className="insight-brief-heading">
        <h2 id="focus-window-heading"><BarChart3 size={18} aria-hidden="true" />{copy.windowTitle}</h2>
        <span>{copy.recentPeriod}</span>
      </header>
      {total > 0 ? <>
        <div className="insight-window-readout" aria-live="polite" aria-atomic="true">
          <p className="insight-window-label">{windows[active] === peak ? copy.peakWindow : copy.selectedWindow}</p>
          <p className="insight-window-time">{windowLabel(active)}</p>
          <p className="insight-window-caption">{copy.windowShare.replace('{duration}', duration(windows[active])).replace('{share}', String(share))}</p>
        </div>
        <div className="insight-window-chart" role="group" aria-labelledby="focus-window-heading">
          {windows.map((minutes, index) => {
            const label = `${windowLabel(index)} · ${duration(minutes)}`
            return <button type="button" key={index} aria-pressed={active === index} aria-label={label} title={label}
              onClick={() => setSelected(index)}>
              <span className="insight-window-track" aria-hidden="true">
                <span style={{ height: minutes ? `max(3px, ${100 * minutes / peak}%)` : '1px' }} />
              </span>
              <span className="insight-window-tick" aria-hidden="true">{timeLabel(index * FOCUS_WINDOW_HOURS)}</span>
            </button>
          })}
        </div>
      </> : <div className="insight-window-empty"><h3>{copy.noWindow}</h3><p>{copy.noWindowBody}</p></div>}
    </section>
    <SessionOverview data={data} />
  </div>
}
