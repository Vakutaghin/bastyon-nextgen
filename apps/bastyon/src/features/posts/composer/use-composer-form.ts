import { computed, ref } from 'vue'
import type { ArticleContent } from '@/blockchain/core/actions/post-action'
import { readDraft, writeDraft } from './post-draft'
import { useComposerMedia } from './use-composer-media'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
import {
  type ComposerMode,
  type ComposerSource,
  type ComposerSharePrefill,
  type ComposerVideoPrefill,
  isArticleSource,
  parseArticleContent,
  postToComposerData,
  sourceId,
} from '@/features/posts/composer-source'
import { usePostImages } from './use-post-images'
import { usePostTags } from './use-post-tags'
import { usePostPoll } from './use-post-poll'

export interface UsePostComposerOptions {
  /** Колбэк после успешной публикации (txid). Напр. закрыть модалку / перейти в ленту. */
  onPublished?: (txid: string) => void
  /** Режим: create (по умолчанию) / edit / repost. */
  mode?: ComposerMode
  /** Источник для edit (префилл + txidEdit) или repost (txidRepost + превью). */
  source?: ComposerSource | null
  /**
   * Новый пост с уже загруженным своим видео («Медиастудия» → «Создать пост»):
   * видео прикреплено, его название — заголовок. Картинки черновика не
   * подтягиваются: с видео они в одном посте не живут.
   */
  video?: ComposerVideoPrefill | null
  /** Новый пост с готовым текстом и картинками («Поделиться в Bastyon» из приложения). */
  share?: ComposerSharePrefill | null
}

export function useComposerForm(options: UsePostComposerOptions) {
  const { locale } = useI18n()
  const authStore = useAuthStore()
  const mode = options.mode ?? 'create'
  const isEdit = mode === 'edit'
  const isRepost = mode === 'repost'

  const photos = usePostImages()
  const { setFromUrls } = photos
  // Редактируем ли статью (определяем по источнику).
  const editingArticle = isEdit && options.source ? isArticleSource(options.source) : false

  // Префилл по режиму. Черновик читаем только в create. Для статьи message не используется.
  const prefill = isEdit && options.source ? postToComposerData(options.source) : null
  const prefillShare = mode === 'create' && options.share ? options.share : null
  /** Форма живёт черновиком: создание поста, кроме «поделиться» из приложения. */
  const keepsDraft = mode === 'create' && !prefillShare

  const initialText = editingArticle ? '' : (prefill?.message ?? prefillShare?.message ?? '')
  const message = ref(keepsDraft ? readDraft(authStore.getUserAddress) : initialText)
  const prefillVideo = mode === 'create' && options.video?.pointer ? options.video : null
  const caption = ref(prefill?.caption ?? prefillVideo?.title ?? '')
  /** Режим статьи. Включается переключателем в create или при редактировании статьи. */
  const articleMode = ref(editingArticle)
  const tagFields = usePostTags(prefill?.tags ?? prefillShare?.tags ?? [], () =>
    isRepost || articleMode.value ? null : message.value
  )
  const pollFields = usePostPoll()
  const submitting = ref(false)
  // При правке сохраняем видимость и язык оригинала: раньше они сбрасывались
  // на дефолт, и пост «только подписчикам» после исправления опечатки
  // становился публичным, а язык — текущим языком интерфейса (V36).
  const visibility = ref(prefill?.visibility ?? '0')
  const language = ref(prefill?.language || locale.value)

  /** Отложенная публикация: unix-секунды (0 — сразу). */
  const scheduledTime = ref(0)

  // Текст статьи источника уже раскодирован адаптером поста (decodePostBody).
  const articleContent = ref<ArticleContent | null>(
    editingArticle && options.source ? parseArticleContent(options.source) : null
  )

  /** txid редактируемого / репостируемого поста. */
  const editId = ref(isEdit && options.source ? sourceId(options.source) : '')
  const repostId = ref(isRepost && options.source ? sourceId(options.source) : '')
  /** Оригинал для превью в режиме репоста. */
  const repostSource = isRepost ? (options.source ?? null) : null

  // Прежний клиент хранит обложку в images[0], картинки текста в блоках.
  const articleCover = ref(editingArticle ? (prefill?.images[0] ?? '') : '')
  const coverBusy = ref(false)
  if (prefill && !editingArticle && prefill.images.length) setFromUrls(prefill.images)
  if (prefillShare?.images.length) setFromUrls(prefillShare.images)

  /** Триал-аккаунты не могут ограничивать видимость — только публичные посты (legacy). */
  const isTrial = computed(() => authStore.getUserState?.trial === true)
  /** Эффективная видимость с учётом триал-гейтинга. */
  const effectiveVisibility = computed(() => (isTrial.value ? '0' : visibility.value))

  /**
   * Видимость «платным подписчикам» (f='3') — только у автора с назначенной
   * ценой подписки (accSet.paidsubscription), как в старом клиенте: без цены
   * оформить подписку нельзя, и такой пост не увидел бы никто. Цена — из стора
   * платных подписок: только что назначенная видна до подтверждения сетью.
   * Нода не ответила — пункт не показываем; правку поста с f='3' это не ломает.
   */
  const paidSubscriptions = usePaidSubscriptionsStore()
  const ownAddress = authStore.getUserAddress
  if (ownAddress) void paidSubscriptions.ensurePrice(ownAddress)
  const paidVisibilityAvailable = computed(
    () => !!ownAddress && (paidSubscriptions.priceOf(ownAddress) ?? 0) > 0
  )

  const media = useComposerMedia({
    isEdit,
    isRepost,
    source: options.source,
    caption,
    articleMode,
    message,
  })
  if (prefill) media.attachUploaded(prefill.url)
  else if (prefillVideo) media.attachUploaded(prefillVideo.pointer)
  /** В статью грузится картинка: в пост попала бы статья без неё. */
  const articleUploading = ref(false)
  const setArticleUploading = (active: boolean): void => {
    articleUploading.value = active
  }
  /** `caret` — где курсор: слово под ним ещё набирают. Без него текст вставлен целиком. */
  const onMessageInput = (value: string, caret: number | null = null): void => {
    const before = message.value
    message.value = value
    tagFields.addTextTags(before, caret)
    // Черновик персистим только в режиме создания (edit/repost не засоряют его).
    if (keepsDraft) writeDraft(ownAddress, value)
  }

  const onCaptionInput = (value: string): void => {
    caption.value = value
  }

  const onArticleChange = (value: ArticleContent): void => {
    articleContent.value = value
  }

  // --- Отложенная публикация ---
  const setScheduledTime = (unixSeconds: number): void => {
    scheduledTime.value = unixSeconds > 1 ? unixSeconds : 0
  }

  return {
    mode,
    isEdit,
    isRepost,
    repostSource,
    keepsDraft,
    prefillVideo,
    ownAddress,
    locale,
    submitting,
    caption,
    message,
    articleMode,
    articleContent,
    articleCover,
    coverBusy,
    articleUploading,
    setArticleUploading,
    visibility,
    language,
    isTrial,
    effectiveVisibility,
    paidVisibilityAvailable,
    scheduledTime,
    editId,
    repostId,
    onMessageInput,
    onCaptionInput,
    onArticleChange,
    setScheduledTime,
    ...tagFields,
    ...pollFields,
    ...media,
    imagesBusy: photos.busy,
    images: photos.images,
    imagesFull: photos.full,
    base64List: photos.base64List,
    addImageFiles: photos.addFiles,
    removeImage: photos.remove,
    moveImage: photos.move,
    rotateImage: photos.rotate,
    replaceImage: photos.replace,
    clearImages: photos.clear,
    setFromUrls,
  }
}
export type ComposerForm = ReturnType<typeof useComposerForm>
