import { computed, proxyRefs, useCssVars, ref, watch } from 'vue'
import type { VideoPlayerProps } from '@/features/media/player/player-props'
import { useVideoPlayer } from '@/features/media/player/use-video-player'
import { Pause, Play, Volume1, Volume2, VolumeX, RotateCcw } from '@lucide/vue'

export const indicators = {
  play: Play,
  pause: Pause,
  volumeUp: Volume2,
  volumeDown: Volume1,
  volumeOff: VolumeX,
}

export function usePlayer(props: Required<VideoPlayerProps>, end: () => void) {
  const player = proxyRefs(useVideoPlayer(props, end))
  const controls = computed(() =>
    player.touchUi ? player.touchChromeVisible : player.desktopChromeVisible
  )
  const action = computed(() => (player.isEnded ? RotateCcw : player.isPlaying ? Pause : Play))
  const sound = computed(() =>
    player.volume === 0 ? VolumeX : player.volume < 0.5 ? Volume1 : Volume2
  )
  useCssVars(() => ({ 'video-aspect': String(player.frameAspect ?? 16 / 9) }))
  // Карточка в выдаче или вертикальное видео могут быть узкими даже на большом экране.
  const compact = ref(false)
  watch(
    player.containerElement,
    (element, _, cleanup) => {
      if (!element) return
      const measure = () => {
        compact.value = element.clientWidth < 430
      }
      measure()
      const observer = new ResizeObserver(measure)
      observer.observe(element)
      cleanup(() => observer.disconnect())
    },
    { flush: 'post' }
  )
  function stats() {
    if (!player.isQualityMenuOpen) player.toggleQualityMenu()
    player.handleMenuScreen('stats')
  }
  function volume(event: Event) {
    player.setVolume((event.currentTarget as HTMLInputElement).valueAsNumber / 100)
  }
  return { player, action, sound, controls, stats, volume, compact }
}
export type Player = ReturnType<typeof usePlayer>['player']
