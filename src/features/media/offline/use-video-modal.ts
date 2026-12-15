import { useI18n } from 'vue-i18n'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useOnline } from '@/composables/use-online'
import { extractPlainTextFromContent, parseTimecodes } from '@/helpers/content/timecode-parser'
import { userName } from '@/services/user-names'
import { useOfflineFile } from './use-offline-file'
export function useVideoModal() {
  const { t } = useI18n()
  const router = useRouter()
  const store = useOfflineVideosStore()
  const online = useOnline()

  const item = computed(() => store.opened)
  const avatar = useOfflineFile(() => item.value, 'avatar.jpg')
  const authorName = computed(() =>
    item.value ? userName(item.value.meta.author.address, item.value.meta.author.name) : ''
  )
  const description = computed(() =>
    extractPlainTextFromContent(item.value?.meta.description ?? '').trim()
  )
  const chapters = computed(() => parseTimecodes(item.value?.meta.description ?? ''))

  // Открыли с сетью — заодно проверить, не удалил ли автор.
  watch(
    () => item.value?.id,
    () => {
      if (item.value && online.value) store.noteOpened(item.value.meta.peertubeUrl)
    },
    { immediate: true }
  )

  function openPost(): void {
    const postId = item.value?.meta.postId
    store.closePlayer()
    if (postId) void router.push(`/post/${postId}`)
  }

  function remove(): void {
    const id = item.value?.id
    store.closePlayer()
    if (id) void store.remove(id)
  }

  return { t, store, online, item, avatar, authorName, description, chapters, openPost, remove }
}
