import type { Chapter } from '@/helpers/content/timecode-parser'
export interface VideoPlayerProps {
  videoUrl: string
  autoplay?: boolean
  isAudio?: boolean
  chapters?: Chapter[]
  title?: string
  artist?: string
  /** Пауза, когда ролик ушёл с экрана: только в ленте, не в посте и плейлисте. */
  pauseOffscreen?: boolean
}
export const playerDefaults = {
  autoplay: false,
  isAudio: false,
  chapters: () => [],
  title: '',
  artist: '',
  pauseOffscreen: false,
}
