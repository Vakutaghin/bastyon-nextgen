import { canDownloadPost } from '@/services/offline-video/offline-source'
import { formatDateTimeFull } from '@/helpers/common/date-formatter'
import { usePostStatus } from '@/features/posts/card/use-post-status'
import { useRouter } from 'vue-router'
import { useModalStore } from '@/stores/modal-store'
import { usePostsStore } from '@/stores/posts-store'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { useTorMedia } from '@/composables/use-tor-media'
import { usePostViewCounter } from '@/features/posts/card/use-post-views'
import { useCardRestriction } from '@/features/posts/use-post-restriction'
import { usePostMedia, visiblePreviews } from '@/features/posts/card/use-post-media'
import { computed, onMounted } from 'vue'
import { userName } from '@/services/user-names'
import { canEmbedYoutube } from '@/helpers/common/video-embed-url'
import { usePostActions } from '@/features/posts/card/use-post-actions'
import type { Post } from '@/features/posts/card/post-card.types'

export function usePostCard(
  props: { post: Post; showFull: boolean; inModal: boolean },
  onDeleted: (id: string) => void
) {
  const modalStore = useModalStore()
  const router = useRouter()
  const postsStore = usePostsStore()
  const { mediaBlocked, imageBlocked } = useTorMedia()
  const cover = computed(() =>
    props.post.type === 'article' && props.post.images?.length === 1 && !imageBlocked.value
      ? safeHttpImageUrl(props.post.images[0])
      : null
  )
  // Настройки содержимого: встроенные плееры и автоплей — выбор пользователя.
  const prefs = useAppPreferencesStore()

  // Плеер YouTube не работает на странице tauri:// («Ошибка 153») — там превью со ссылкой.
  const youtubeEmbeddable = canEmbedYoutube(
    typeof window !== 'undefined' ? window.location.protocol : undefined
  )
  const { videoPlayerRef, chapters, previewItems, handleSeekTimecode } = usePostMedia(
    () => props.post
  )

  const visiblePreviewItems = computed(() =>
    visiblePreviews(previewItems.value, prefs, mediaBlocked.value)
  )

  // «Скачать» — у ролика или трека и в ленте, и на странице поста; прямой эфир не
  // качается. Где скачивать некуда (браузер без места для файлов), кнопка так и
  // скажет — честнее, чем молча её прятать.
  const canDownload = computed(() => canDownloadPost(props.post))
  onMounted(() => {
    // Pending-пост НЕ регистрируем: он лёг бы под ключом txid и после подтверждения
    // затенял бы реальный пост в getPostByShareId(txid) (реальный регистрируется
    // под числовым id) — звёзды/голоса показывали бы 0 до перезагрузки.
    if (props.post.id !== undefined && !props.post.pending) {
      postsStore.registerPost(props.post)
    }
  })

  const isRepost = computed<boolean>(() => !!props.post.repost)
  const hasMedia = computed<boolean>(
    () =>
      (props.post.images?.length ?? 0) > 0 ||
      props.post.type === 'video' ||
      props.post.type === 'audio'
  )
  // Профиль автора оригинала есть не всегда: без него имя догружается (user-names).
  const repostAuthorName = computed<string>(() =>
    userName(props.post.repostAuthor?.address, props.post.repostAuthor?.name)
  )

  const restricted = useCardRestriction(() => props.post)
  const { downloadQualities, viewsCount, viewsLabel } = usePostViewCounter(
    () => props.post,
    () => !!restricted.value || mediaBlocked.value,
    () => props.showFull || props.inModal
  )
  const restriction = computed(() => restricted.value?.reason ?? null)
  const restrictedAuthor = computed(() => restricted.value?.author ?? '')
  const { pendingLabel, visibilityLabel, dismissFailed } = usePostStatus(props)
  const actions = usePostActions(props, onDeleted)
  const { postId } = actions
  // Страница поста. У поста в мемпуле её ещё нет: время остаётся подписью.
  const postPath = computed<string>(() =>
    postId.value && !props.post.pending ? `/post/${postId.value}` : ''
  )
  const postHref = computed<string>(() =>
    postPath.value ? router.resolve(postPath.value).href : ''
  )

  /**
   * Статья в ленте открывается не только кнопкой «Читать статью», но и
   * обложкой и заголовком — как превью статьи во ВКонтакте. Картинки самой
   * статьи смотрят уже в ней.
   */
  const opensArticle = computed<boolean>(() => props.post.type === 'article' && !props.showFull)

  /** В ленте — окно поверх ленты, место в ней остаётся; из окна — страница поста. */
  function openPost(): void {
    if (!props.showFull) {
      modalStore.openPostModal(props.post as never)
      return
    }
    if (props.inModal && postPath.value) void router.push(postPath.value)
  }
  const originalAuthorFormattedTime = computed<string>(() => {
    const ts = props.post.repostOriginalTimestamp
    if (ts == null) return ''
    return formatDateTimeFull(ts)
  })

  return {
    ...actions,
    videoPlayerRef,
    mediaBlocked,
    prefs,
    youtubeEmbeddable,
    chapters,
    handleSeekTimecode,
    visiblePreviewItems,
    canDownload,
    downloadQualities,
    viewsCount,
    viewsLabel,
    isRepost,
    cover,
    hasMedia,
    repostAuthorName,
    restriction,
    restrictedAuthor,
    pendingLabel,
    dismissFailed,
    visibilityLabel,
    postHref,
    opensArticle,
    openPost,
    originalAuthorFormattedTime,
  }
}
