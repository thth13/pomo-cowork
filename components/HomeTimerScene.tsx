'use client'

import type { TimerScene } from '@/lib/timerScenes'
import type { AmbientMixer } from '@/hooks/useAmbientSounds'
import { useI18n } from './I18nProvider'
import SceneWallpapers, { useSceneWallpaper } from './SceneWallpapers'
import SceneBackdrop from './SceneBackdrop'
import AestheticTimerStage from './seo/AestheticTimerStage'
import { CompactSounds } from './seo/SeoWorkspace'
import PomodoroTimer from './PomodoroTimer'
import styles from './seo/LocalStudyTimer.module.css'
import '@/app/(tools)/tools.css'
import '@/app/(tools)/aesthetic-timer.css'
import '@/app/(tools)/aesthetic-study-timer/sunset.css'
import '@/app/(tools)/rain-timer/rain.css'
import './sceneWindows.css'
import './homeTimerScene.css'

const aestheticDefaults = { workDuration: 25, shortBreak: 5, longBreak: 15, longBreakAfter: 4 }

export default function HomeTimerScene({ scene, mixer, idleTitle, onSessionComplete }: {
  scene: Exclude<TimerScene, 'classic'>
  mixer: AmbientMixer
  idleTitle: string
  onSessionComplete: () => void
}) {
  const { language, t } = useI18n()
  const wallpaper = useSceneWallpaper(scene)
  const backdrop = wallpaper.background && <SceneBackdrop key={wallpaper.background.id} background={wallpaper.background} />
  const common = { idleTitle, onSessionComplete, showRoomSwitch: false, keepMainTimerVisible: true }
  return <>
    <SceneWallpapers scene={scene} selected={wallpaper.selected} select={wallpaper.select} />
    <section id="workspace-timer" data-catalog={!!wallpaper.background || undefined} className="home-timer-scene seo-shell" data-wallpaper={wallpaper.selected} style={wallpaper.style} aria-label={t.nav.timer}>
      {scene === 'aesthetic' ? <div id="seo-content" className="seo-content-aesthetic-timer">
        <div id="focus-timer">
          <AestheticTimerStage home backdrop={backdrop} heading={language === 'es' ? 'Temporizador aesthetic' : 'Aesthetic timer'} sounds={<CompactSounds mixer={mixer} />}>
            <PomodoroTimer {...common} presentation="aesthetic" timerFont="cormorant" initialSettings={aestheticDefaults} />
          </AestheticTimerStage>
        </div>
      </div> : <div id="seo-content" data-local-timer={scene} className={styles[scene]}>
        {(scene === 'cozy' || scene === 'anime') && backdrop}
        <PomodoroTimer {...common} studyScene={scene} sceneBackdrop={backdrop} />
      </div>}
    </section>
  </>
}
