import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import type { PostAudio } from '@/helpers/content/post-audios'
/** Сколько строк видно в свёрнутом списке. */
const COLLAPSED = 5

export interface AudioRowProps {
  audios: PostAudio[]
  /** Какая запись выбрана; -1 — никакая. */
  current: number
  playing: boolean
  /** Показать весь список сразу (страница поста). */
  expanded?: boolean
}
export function useAudioRows(props: AudioRowProps) {
  const { t } = useI18n()
  const opened = ref(false)

  // Одна лишняя строка занимает столько же, сколько «Показать все».
  const collapsed = computed(
    () => !props.expanded && !opened.value && props.audios.length > COLLAPSED + 1
  )
  const shown = computed(() =>
    collapsed.value ? props.audios.slice(0, Math.max(COLLAPSED, props.current + 1)) : props.audios
  )

  function titleOf(index: number): string {
    return props.audios[index]?.title || t('media.partN', { n: index + 1 })
  }

  function rowLabel(index: number): string {
    const action = index === props.current && props.playing ? t('media.pause') : t('media.play')
    return `${action}: ${titleOf(index)}`
  }
  return { shown, opened, titleOf, rowLabel }
}
