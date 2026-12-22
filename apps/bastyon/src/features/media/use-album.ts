import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { useAuthStore } from '@/blockchain'
import { usePlayback } from '@/composables/use-playback'
import { totalDuration, type PostAudio } from '@/helpers/content/post-audios'
import { acceptTorBypass, audioState, seek, toggle } from '@/services/media/audio-engine'
import { savedPart } from '@/services/media/audio-positions'
import { fetchMediaInfo, type MediaInfo } from '@/services/media/media-info'
import { postId, toQueueItems } from '@/services/media/media-post'
import { queuePostId } from '@/stores/playback-queue-store'
import type { AdaptedPost } from '@/types/adapted-post'
export interface AlbumProps {
  post: AdaptedPost
  audios: PostAudio[]
  /** Заголовок поста — подпись очереди в мини-плеере. */
  title: string
  /** Весь список сразу (страница поста). */
  expanded?: boolean
  /** Играть сразу: пост открыли нажатием на воспроизведение. */
  autoplay?: boolean
}

export function useAlbum(props: AlbumProps) {
  const { t } = useI18n()
  const { queue, playAll } = usePlayback()
  const authStore = useAuthStore()
  const state = audioState

  /** Обложка и длительности, которых нет в посте, — от ноды. */
  const info = shallowRef<Map<string, MediaInfo>>(new Map())
  const coverFailed = ref(false)

  const id = computed(() => postId(props.post))
  const list = computed<PostAudio[]>(() =>
    props.audios.map((audio) => ({
      ...audio,
      duration: audio.duration ?? info.value.get(audio.url)?.duration ?? null,
    }))
  )
  const total = computed(() => totalDuration(list.value))
  const { imageBlocked } = useTorMedia()
  const cover = computed(() =>
    imageBlocked.value
      ? null
      : safeHttpImageUrl(
          info.value.get(props.audios[0]?.url ?? '')?.thumbnail ?? props.post.images?.[0]
        )
  )
  watch(cover, () => {
    coverFailed.value = false
  })

  const items = computed(() =>
    toQueueItems(
      { ...props.post, audios: list.value },
      info.value.get(props.audios[0]?.url ?? '') ?? null
    )
  )

  /** Играет (или стоит на паузе) запись этого поста. */
  const isCurrent = computed(
    () =>
      queue.current?.type === 'audio' &&
      !!queue.current.postId &&
      queuePostId(queue.current) === id.value
  )
  const currentIndex = computed(() =>
    isCurrent.value ? items.value.findIndex((item) => item.id === queue.current?.id) : -1
  )
  const playing = computed(() => isCurrent.value && state.playing)
  const duration = computed(() => state.duration || list.value[currentIndex.value]?.duration || 0)
  const progress = computed(() =>
    duration.value ? Math.round(Math.min(100, (state.position / duration.value) * 100)) : 0
  )

  const partTitle = (index: number): string =>
    list.value[index]?.title || t('media.partN', { n: index + 1 })

  /** С какой записи продолжить: на ней остановились в прошлый раз. */
  const resumeIndex = ref(0)
  function refreshResume(): void {
    const part = savedPart(authStore.getUserAddress || null, id.value)
    resumeIndex.value = Math.max(
      0,
      items.value.findIndex((item) => item.id === part)
    )
  }

  watch([id, () => authStore.getUserAddress], refreshResume, { immediate: true })
  // Включили другое — вернутся сюда на ту же запись.
  watch(isCurrent, (current) => {
    if (!current) refreshResume()
  })

  const nowTitle = computed(() => {
    if (currentIndex.value >= 0) return partTitle(currentIndex.value)
    return resumeIndex.value > 0
      ? t('media.continuePart', { title: partTitle(resumeIndex.value) })
      : partTitle(0)
  })

  function start(index: number): void {
    // Главы — по порядку: «Перемешать», включённое для музыки, здесь ни к чему.
    if (queue.shuffle) queue.toggleShuffle()
    playAll(items.value, index, { title: props.title, path: `/post/${id.value}` })
  }

  function select(index: number): void {
    if (index === currentIndex.value) {
      toggle()
      return
    }
    const target = items.value[index]
    const queued = queue.items.findIndex((item) => item.id === target?.id)
    if (queued >= 0 && isCurrent.value) queue.jump(queued)
    else start(index)
  }

  function toggleMain(): void {
    if (currentIndex.value >= 0) {
      toggle()
      return
    }
    start(resumeIndex.value)
  }

  function onSeek(event: Event): void {
    seek(Number((event.target as HTMLInputElement).value))
  }

  onMounted(() => {
    if (props.autoplay && !isCurrent.value) start(resumeIndex.value)
    const unknown = props.audios.filter((audio) => !audio.duration).map((audio) => audio.url)
    const urls = [props.audios[0]?.url ?? '', ...unknown].filter(Boolean)
    void fetchMediaInfo(urls).then((found) => {
      if (found.size) info.value = found
    })
  })
  return {
    state,
    list,
    total,
    cover,
    coverFailed,
    isCurrent,
    currentIndex,
    playing,
    duration,
    progress,
    nowTitle,
    select,
    toggleMain,
    onSeek,
    acceptTorBypass,
  }
}
