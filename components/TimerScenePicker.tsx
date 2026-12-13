'use client'

import Image from 'next/image'
import { Check } from 'lucide-react'
import { sceneLabels } from '@/lib/timerScenes'
import { useTimerScene } from '@/store/useTimerScene'
import { useWorkspaceModeStore } from '@/store/useWorkspaceModeStore'
import TimerScenePreview from './TimerScenePreview'

const styles = [
  { id: 'classic', preview: null, time: '25:00' },
  { id: 'aesthetic', preview: 'alpine-lake-thumb', time: '25:00' },
  { id: 'pastel', preview: 'sunset-lake', time: '25:00' },
  { id: 'rain', preview: 'rainy-street', time: '50:00' },
] as const

export default function TimerScenePicker({ onSelect }: { onSelect: () => void }) {
  const scene = useTimerScene(state => state.scene)
  return <div className="workspace-style-grid">
    {styles.map(({ id, preview, time }) => <button key={id} type="button" aria-pressed={scene === id}
      data-style={id} onClick={() => {
        useTimerScene.getState().select(id)
        useWorkspaceModeStore.getState().setMode('timer')
        onSelect()
      }}>
      <span className={preview ? 'workspace-style-sample' : 'workspace-style-sample workspace-background-grid'} aria-hidden="true" data-no-translate>
        {preview && <Image src={`/backgrounds/aesthetic/${preview}.webp`} fill sizes="260px" alt="" />}
        <TimerScenePreview scene={id} time={time} />
      </span>
      <span>{sceneLabels[id]}{scene === id && <Check size={16} aria-hidden="true" />}</span>
    </button>)}
  </div>
}
