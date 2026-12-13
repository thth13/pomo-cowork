'use client'

import {
  BarChart3, BookOpen, ChevronDown, Coffee, Droplet, Headphones, Image as ImageIcon,
  Layers, ListChecks, Maximize2, Menu, Palette, PenLine, PictureInPicture2, Play,
  RotateCcw, Settings, UserRound, UsersRound,
} from 'lucide-react'
import { gardenCopy } from '@/lib/i18n/garden'
import { taskPickerCopy } from '@/lib/i18n/taskPicker'
import { workspaceToolIcons } from '@/lib/workspaceToolIcons'
import { useI18n } from './I18nProvider'
import { TimerEffects } from './TimerEffects'

const tools = ['chat', 'tasks', 'notes', 'calendar', 'stats', 'sounds', 'music'] as const
const sessions = [
  { color: '#de926c', time: '12:48', progress: 21 },
  { color: '#739d93', time: '06:25', progress: 32 },
  { color: '#9a8ab9', time: '18:02', progress: 12 },
]
const panel = { fill: 'var(--sample-panel)', stroke: 'var(--sample-edge)', strokeWidth: .8 }

function WorkspaceChrome({ classic }: { classic: boolean }) {
  const { language, t } = useI18n()
  const radius = classic ? 3 : 10
  return <>
    {!classic && [Layers, ImageIcon].map((Icon, i) =>
      <g key={i} transform={`translate(${8 + i * 36} 7)`}>
        <rect {...panel} width="32" height="17" rx="9" />
        <Icon x={6} y={3.5} size={10} /><ChevronDown x={19} y={5} size={7} />
      </g>
    )}
    <g transform="translate(325 7)">
      <rect {...panel} width="67" height="17" rx={radius} />
      <UserRound x={5} y={3.5} size={10} />
      <path d="M20 1V16" stroke="var(--sample-edge)" />
      <Menu x={25} y={3.5} size={10} />
      <text x="49" y="11.5">{gardenCopy[language].menu}</text>
    </g>
    <g transform="translate(8 40)">
      <rect {...panel} width="24" height="144" rx={radius} />
      {tools.map((tool, i) => {
        const Icon = workspaceToolIcons[tool]
        return <Icon key={tool} x={6} y={6 + i * 20} size={12} />
      })}
    </g>
    <g transform="translate(312 53)">
      <rect {...panel} width="80" height="19" rx={radius} />
      {!classic && <UsersRound size={11} x={6} y={4} />}
      <text x={classic ? 36 : 44} y="12" fontSize={classic ? 6.5 : 7.5} fontWeight="600">
        {classic ? t.activeSessions.title : 'Coworking'}
      </text>
      <circle cx="72" cy="9.5" r="2.4" fill="#70b68c" />
      {sessions.map(({ color, time, progress }, i) =>
        <g key={color} transform={`translate(0 ${23 + i * 33})`}>
          <rect {...panel} width="80" height="29" rx={radius} />
          <circle cx="14" cy="14" r="9" fill={color} />
          <UserRound x={8} y={8} size={12} color="#fff" />
          <circle cx="21" cy="20" r="2.7" fill="#81d8a1" stroke="var(--sample-panel)" />
          <rect x="29" y="7" width={18 - i * 3} height="3.5" rx="1.75" opacity=".75" />
          <text x="73" y="11" textAnchor="end" fontSize="7" fontWeight="600" fill="var(--sample-accent)">{time}</text>
          <rect x="29" y="14" width={34 + i * 4} height="2.5" rx="1.25" opacity=".32" />
          <rect x="29" y="21" width="43" height="2" rx="1" opacity=".15" />
          <rect x="29" y="21" width={progress} height="2" rx="1" fill="var(--sample-accent)" />
        </g>
      )}
    </g>
  </>
}

function FocusModes({ classic }: { classic: boolean }) {
  const { t } = useI18n()
  return <g transform={`translate(200 ${classic ? 176 : 33})`} fontSize="7.5">
    {!classic && <rect {...panel} x="-93" width="186" height="20" rx="10" />}
    <rect x="-91" y="2" width="46" height="16" rx={classic ? 1 : 8} fill="var(--sample-accent)" opacity=".18" />
    {classic && <path d="M-78 18h20" stroke="var(--sample-accent)" strokeWidth="2" />}
    <text x="-68" y="13" fontWeight="600" fill="var(--sample-accent)">{t.timer.focus}</text>
    <text x="-11" y="13">{t.timer.shortBreak}</text>
    <text x="56" y="13">{t.timer.longBreak}</text>
  </g>
}

function StudyModes({ rain }: { rain: boolean }) {
  const { language } = useI18n()
  return <g transform="translate(143 32)">
    <rect {...panel} width="114" height="22" rx="11" />
    <rect x="2" y="2" width="55" height="18" rx="9" fill="#fff" opacity={rain ? .18 : .88} />
    <BookOpen x={8} y={6} size={10} /><text x="36" y="14">{language === 'es' ? 'Estudio' : 'Study'}</text>
    <Coffee x={63} y={6} size={10} /><text x="91" y="14">{language === 'es' ? 'Pausa' : 'Break'}</text>
  </g>
}

// An inert scale drawing keeps the four cards independent of the live session.
export default function TimerScenePreview({ scene, time }: {
  scene: 'classic' | 'aesthetic' | 'pastel' | 'rain'
  time: string
}) {
  const { t, language } = useI18n()
  const classic = scene === 'classic'
  const rain = scene === 'rain'
  const study = rain || scene === 'pastel'
  const actionWidth = study ? 94 : 68
  const start = study ? (language === 'es' ? 'Estudiar' : 'Start studying') : t.timer.start
  return <>
    {rain && <TimerEffects effect="rain" preview />}
    <svg viewBox="0 0 400 224" fill="currentColor" fontSize="8" fontWeight="500" textAnchor="middle" focusable="false">
      <WorkspaceChrome classic={classic} />
      {classic && <g transform="translate(200 53)">
        <PictureInPicture2 x={-85} y={-6} size={12} />
        <rect x={language === 'es' ? -30 : -22} y="-2" width="4" height="4" fill="var(--sample-accent)" />
        <text y="3" letterSpacing="1">{t.timer.work.toUpperCase()}</text>
        <Palette x={54} y={-6} size={12} /><Settings x={74} y={-6} size={12} />
      </g>}
      {study ? <StudyModes rain={rain} /> : <FocusModes classic={classic} />}
      <text className="workspace-style-time" x="200" y={classic ? 100 : 104}>{time}</text>
      {study ? <>
        <path d="M142 116H191M209 116H258" stroke="currentColor" opacity=".38" />
        {rain ? <Droplet x={194} y={110} size={12} color="var(--sample-accent)" />
          : <path d="M200 110Q201 115 206 116Q201 117 200 122Q199 117 194 116Q199 115 200 110" />}
      </> : <>
        <path d={classic ? 'M130 113H270' : 'M166 113H234'} stroke="currentColor" strokeWidth={classic ? 3 : 1}
          strokeDasharray={classic ? '4 2' : undefined} opacity=".32" />
        <text x="200" y="131">{taskPickerCopy[language].prompt}</text>
        <ChevronDown x={257} y={124} size={9} />
      </>}
      <g transform={`translate(200 ${study ? 128 : 140})`}>
        {study && <>
          <circle {...panel} cx="-62" cy="11" r="11" />
          <RotateCcw x={-68} y={5} size={12} />
        </>}
        <rect x={-actionWidth / 2} width={actionWidth} height="22" rx={classic ? 3 : 11} fill="var(--sample-action)" />
        <g color="var(--sample-action-ink)" fill="currentColor">
          <Play x={study && language === 'en' ? -39 : -24} y={6} size={10} fill="currentColor" />
          <text x="7" y="14" fontSize="9" fontWeight="600">{start}</text>
        </g>
        {!classic && <g transform={`translate(${actionWidth / 2 + 17} 11)`}>
          <circle {...panel} r="11" /><Settings x={-6} y={-6} size={12} />
        </g>}
      </g>
      {rain && <g transform="translate(200 165)">
        <PenLine x={-66} y={-8} size={9} /><text>{taskPickerCopy[language].prompt}</text>
      </g>}
      {scene === 'pastel' && <g transform="translate(138 157)">
        <rect {...panel} width="124" height="34" rx="7" />
        <ListChecks x={7} y={4} size={10} /><text x="62" y="12">{t.timer.currentTask}</text>
        <path d="M6 17H118" stroke="currentColor" opacity=".16" />
        <BookOpen x={7} y={21} size={10} /><text x="62" y="29">{language === 'es' ? 'Asignatura' : 'Subject'}</text>
        <ChevronDown x={108} y={5} size={8} /><ChevronDown x={108} y={22} size={8} />
      </g>}
      {!classic && scene !== 'pastel' && <g transform={`translate(174 ${rain ? 174 : 169})`}>
        <rect {...panel} width="52" height="17" rx="9" />
        <ListChecks x={8} y={3} size={11} /><BarChart3 x={33} y={3} size={11} />
      </g>}
      {!classic && <g transform="translate(0 199)">
        {scene !== 'pastel' && <g transform={`translate(${rain ? 8 : 144} 0)`}>
          <rect {...panel} width="80" height="17" rx="9" />
          <Headphones x={6} y={3} size={11} />
          {rain ? <><path d="M24 8.5H70" stroke="currentColor" opacity=".6" /><circle cx="41" cy="8.5" r="3" /></>
            : <text x="47" y="11.5">{gardenCopy[language].toolLabels.sounds}</text>}
        </g>}
        <g transform={`translate(${scene === 'aesthetic' ? 229 : 361} 0)`}>
          <rect {...panel} width="31" height="17" rx="9" />
          <Maximize2 x={10} y={3} size={11} />
        </g>
      </g>}
    </svg>
  </>
}
