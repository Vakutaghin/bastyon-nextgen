import { onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { usePlayerSession } from '@/features/media/player/use-player-session'
import type { Film } from './use-library'

export function useTvPlayer(film: Film) {
  const session = usePlayerSession(
    {
      videoUrl: film.url,
      autoplay: false,
      isAudio: false,
      audioId: '',
      chapters: [],
      title: film.title,
      artist: film.artist,
      pauseOffscreen: false,
    },
    () => {}
  )
  const { error } = session.stream
  const visible = ref(true)
  const main = useTemplateRef<HTMLButtonElement>('main')
  const bookmark = useTemplateRef<HTMLButtonElement>('bookmark')
  const back = useTemplateRef<HTMLButtonElement>('back')
  let timer: ReturnType<typeof setTimeout>
  function reveal() {
    visible.value = true
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (document.activeElement === main.value) visible.value = false
    }, 4000)
  }
  function toggle() {
    reveal()
    if (error.value) void session.initPlayer(true)
    else session.togglePlay()
  }
  function keydown(event: KeyboardEvent) {
    const key = event.key
    if (key === 'Escape' || key === 'Backspace') return
    reveal()
    switch (key) {
      case 'MediaPause':
        if (session.isPlaying.value) toggle()
        break
      case 'MediaPlay':
        if (!session.isPlaying.value) toggle()
        break
      case 'MediaPlayPause':
      case ' ':
        toggle()
        break
      case 'Enter':
        if (!event.repeat)
          (
            [bookmark.value, back.value].find((el) => el === document.activeElement) ?? main.value
          )?.click()
        break
      case 'ArrowUp':
        bookmark.value?.focus()
        break
      case 'ArrowDown':
        main.value?.focus()
        break
      case 'ArrowLeft':
      case 'ArrowRight':
        if (document.activeElement !== main.value) {
          if (key === 'ArrowLeft') back.value?.focus()
          else bookmark.value?.focus()
          break
        }
        session.seekBy(key === 'ArrowLeft' ? -10 : 10)
        break
      case 'MediaFastForward':
      case 'MediaRewind':
        session.seekBy(key === 'MediaRewind' ? -10 : 10)
        break
      default:
        return
    }
    event.preventDefault()
  }
  function pauseOnHide() {
    if (document.hidden) session.videoElement.value?.pause()
  }
  onMounted(() => {
    main.value?.focus()
    reveal()
    window.addEventListener('keydown', keydown, true)
    document.addEventListener('visibilitychange', pauseOnHide)
    void session.initPlayer(true)
  })
  onUnmounted(() => {
    clearTimeout(timer)
    window.removeEventListener('keydown', keydown, true)
    document.removeEventListener('visibilitychange', pauseOnHide)
  })
  return { toggle, visible, reveal, error, session }
}
