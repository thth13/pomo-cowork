'use client'

import Highcharts from 'highcharts'
import 'highcharts/modules/accessibility'
import HighchartsReact from 'highcharts-react-official'

export type DailyVisits = { day: string; visits: number }

export default function AdminVisitorChart({ days, period }: { days: DailyVisits[]; period?: string }) {
  const options: Highcharts.Options = {
    chart: { height: 250, backgroundColor: 'transparent', animation: false, style: { fontFamily: 'inherit' } },
    title: { text: undefined },
    accessibility: { description: `First visits per day for ${period ?? 'the last 30 days'} in Kyiv, for the selected referrer.` },
    credits: { enabled: false },
    legend: { enabled: false },
    time: { timezone: 'UTC' },
    xAxis: {
      type: 'datetime',
      crosshair: { color: 'var(--admin-muted)', dashStyle: 'ShortDash' },
      tickPixelInterval: 95,
      lineColor: 'var(--admin-line)',
      tickLength: 0,
      labels: { format: '{value:%e %b}', style: { color: 'var(--admin-secondary)' } },
    },
    yAxis: {
      title: { text: undefined },
      min: 0,
      softMax: 1,
      allowDecimals: false,
      gridLineColor: 'var(--admin-line)',
      labels: { style: { color: 'var(--admin-secondary)' } },
    },
    tooltip: {
      shared: true,
      xDateFormat: '%A, %e %b %Y',
      pointFormat: 'First visits: <b>{point.y:,.0f}</b>',
      backgroundColor: 'var(--admin-surface)',
      borderColor: 'var(--admin-line)',
      style: { color: 'var(--admin-ink)' },
    },
    series: [{
      type: 'spline',
      name: 'First visits',
      color: 'var(--admin-accent)',
      lineWidth: 3,
      animation: false,
      // A single day has no line to draw, so show its point.
      marker: { enabled: days.length === 1, states: { hover: { enabled: true, radius: 4 } } },
      data: days.map(({ day, visits }) => [Date.parse(day), visits]),
    }],
  }

  return <section className="admin-overview-panel admin-visitor-chart" aria-labelledby="visitor-chart-heading">
    <div className="admin-panel-heading">
      <h2 id="visitor-chart-heading">Daily first visits</h2>
      <p>{period ?? 'Last 30 days, including today'} · Kyiv time</p>
    </div>
    <HighchartsReact highcharts={Highcharts} options={options} />
  </section>
}
