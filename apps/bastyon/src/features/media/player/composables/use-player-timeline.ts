import { computed, onBeforeUnmount, ref, watch, useTemplateRef } from 'vue'
import { findActiveChapterIndex, type Chapter } from '@/helpers/content/timecode-parser'
export interface TimelineProps {
  /** Видна вместе с панелью. */
  visible: boolean
  /** Телефон, панель спрятана, ролик идёт: тонкая линия у края. */
  mini: boolean
  touch: boolean
  /** Просмотрено, %. */
  progress: number
  /** Загружено — готовая ширина, например «40%». */
  buffered: string
  duration: number
  currentTime: number
  chapterMarkers: number[]
  chapters: Chapter[]
  formatTime: (seconds: number) => string
}

export function usePlayerTimeline(
  props: Pick<
    TimelineProps,
    'touch' | 'duration' | 'chapters' | 'progress' | 'buffered' | 'formatTime'
  >,
  seek: (event: PointerEvent) => void
) {
  const rootRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('rootRef')
  /** Положение курсора над полосой (0…1), пока мышь над ней. */
  const hoverX = ref<number | null>(null)
  /** Положение пальца или мыши, пока полосу тянут (0…1). */
  const dragX = ref<number | null>(null)

  function rootEl(): HTMLElement | null {
    const r = rootRef.value
    if (r instanceof HTMLElement) return r
    return r?.$el instanceof HTMLElement ? r.$el : null
  }

  function fractionAt(clientX: number): number | null {
    const el = rootEl()
    if (!el) return null
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return null
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
  }

  function onHover(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return
    hoverX.value = fractionAt(event.clientX)
  }

  function onWindowMove(event: PointerEvent): void {
    dragX.value = fractionAt(event.clientX)
  }

  function stopDrag(): void {
    dragX.value = null
    window.removeEventListener('pointermove', onWindowMove)
    window.removeEventListener('pointerup', stopDrag)
    window.removeEventListener('pointercancel', stopDrag)
  }

  function onPointerDown(event: PointerEvent): void {
    if (!props.duration) return
    dragX.value = fractionAt(event.clientX)
    window.addEventListener('pointermove', onWindowMove)
    window.addEventListener('pointerup', stopDrag)
    window.addEventListener('pointercancel', stopDrag)
    seek(event)
  }

  const tipRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('tipRef')
  /** Половина ширины подсказки; одно время — около 80px. */
  const tipHalf = ref(40)

  /** Время (и глава) над курсором или пальцем — как у YouTube. */
  const tooltip = computed(() => {
    const x = dragX.value ?? (props.touch ? null : hoverX.value)
    if (x === null || !props.duration) return null
    const time = x * props.duration
    const index = props.chapters.length ? findActiveChapterIndex(props.chapters, time) : -1
    // У краёв подсказка прижимается, чтобы не вылезать за ролик: с названием
    // главы она втрое шире, чем одно время.
    const half = `${tipHalf.value}px`
    return {
      left: `clamp(${half}, ${x * 100}%, calc(100% - ${half}))`,
      time: props.formatTime(time),
      chapter: index >= 0 ? (props.chapters[index]?.label ?? '') : '',
    }
  })

  /** Положения полосок, ползунка и подсказки — переменными для стилей. */
  const positions = computed(() => ({
    '--progress-played': `${props.progress}%`,
    '--progress-loaded': props.buffered,
    '--progress-hover': `${(hoverX.value ?? 0) * 100}%`,
    '--progress-tip': tooltip.value?.left ?? '0px',
  }))

  watch(
    () => tooltip.value && `${tooltip.value.chapter}|${tooltip.value.time.length}`,
    () => {
      const tip = tipRef.value
      const el = tip instanceof HTMLElement ? tip : tip?.$el
      if (el?.offsetWidth) tipHalf.value = Math.ceil(el.offsetWidth / 2)
    },
    { flush: 'post' }
  )

  onBeforeUnmount(stopDrag)
  return { hoverX, dragX, positions, tooltip, onPointerDown, onHover }
}
