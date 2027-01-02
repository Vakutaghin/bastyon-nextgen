import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/blockchain'
import { findActiveChapterIndex, type Chapter } from '@/helpers/content/timecode-parser'
import { bookmarks, editBookmark, parseListeningTime, clock } from '@/services/media/listening'
import { savedPosition } from '@/services/media/audio-positions'
import type { SleepTimer } from '@/features/media/use-sleep-timer'

export interface ListeningProps {
  id?: string
  duration: number
  position: number
  chapters?: readonly Chapter[]
  parts?: readonly { index: number; id: string; title: string; duration: number | null }[]
  timer?: SleepTimer
  playing?: boolean
  mini?: boolean
  messageTime?: string
}

export function useListening(p: ListeningProps, seek: (seconds: number) => void) {
  const auth = useAuthStore()
  const owner = computed(() => auth.getUserAddress || null)
  const open = ref(false)
  const input = ref('')
  const invalid = ref(false)
  const name = ref('')
  const markAt = ref<number | null>(null)
  const failed = ref(false)
  const list = ref<ReturnType<typeof bookmarks>>([])
  const resume = ref<number | null>(null)
  const time = computed(() => p.position || resume.value || 0)
  const chapters = computed(
    () => p.chapters?.filter((c) => !p.duration || c.start < p.duration) ?? []
  )
  const current = computed(() => findActiveChapterIndex(chapters.value, time.value))
  function refresh() {
    resume.value = p.id ? savedPosition(owner.value, p.id) : null
  }
  watch(
    [owner, () => p.id],
    () => {
      open.value = false
      refresh()
    },
    { immediate: true }
  )
  watch(
    () => p.playing,
    (playing) => {
      if (!playing) refresh()
    }
  )
  function show() {
    refresh()
    list.value = p.id ? bookmarks(owner.value, p.id) : []
    input.value = clock(time.value)
    markAt.value = null
    invalid.value = failed.value = false
    open.value = true
  }
  function go(seconds: number) {
    if (!Number.isFinite(seconds) || (p.duration > 0 && seconds >= p.duration)) {
      invalid.value = true
      return
    }
    seek(Math.max(0, seconds))
    open.value = false
  }
  function jump() {
    const seconds = parseListeningTime(input.value, p.duration)
    if (seconds === null) invalid.value = true
    else go(seconds)
  }
  function startMark() {
    markAt.value = Math.floor(time.value)
    name.value = list.value.find((mark) => mark.time === markAt.value)?.name ?? ''
  }
  function edit(seconds: number, label: string | null) {
    if (!p.id) return
    failed.value = !editBookmark(owner.value, p.id, seconds, label)
    if (!failed.value) {
      list.value = bookmarks(owner.value, p.id)
      markAt.value = null
    }
  }
  return {
    open,
    input,
    invalid,
    name,
    markAt,
    failed,
    list,
    resume,
    time,
    chapters,
    current,
    show,
    go,
    jump,
    startMark,
    edit,
  }
}
