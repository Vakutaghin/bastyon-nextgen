import type { DialogOptions } from '@/services/dialog-types'
import { computed, ref, watch } from 'vue'
import type { Post } from './post-card.types'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { useAuthStore } from '@/blockchain'
import { useModalStore } from '@/stores/modal-store'
import { useReportStore } from '@/stores/report-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { useRelationActions } from '@/composables/use-relation-actions'
import { useBoostStore } from '@/stores/boost-store'
import { useChainInfoStore } from '@/stores/chain-info-store'
import { usePinnedPostsStore } from '@/stores/pinned-posts-store'
import { appToast } from '@/services/toast/app-toast'
import { isTxid } from '@/helpers/content/txid'
import { requireAuth } from '@/composables/use-auth-gate'
import { useAddToListStore } from '@/stores/add-to-list-store'
import { chatLinks, publicEmbedCode, publicPostUrl } from '@/helpers/common/share-origin'
import { parsePoll } from '@/helpers/content/poll'
import { postAudios } from '@/helpers/content/post-audios'
import { usePostDelete } from './use-post-delete'
import { calculateAverageRating, decodeUrlEncoded, getPostShareId } from './helpers'
import { isWithinEditWindow } from '@/helpers/content/edit-window'

export function usePostActions(
  props: { post: Post },
  onDeleted: (id: string) => void,
  ask?: (options: DialogOptions) => void
) {
  const { t } = useI18n()
  const modalStore = useModalStore()
  const authStore = useAuthStore()
  /** Свой ли это пост (для показа кнопки редактирования). */
  const isOwnPost = computed<boolean>(
    () => !!props.post.author?.address && props.post.author.address === authStore.getUserAddress
  )
  /** Свой пост, и сеть ещё примет правку (helpers/content/edit-window). */
  const canEdit = computed<boolean>(
    () => isOwnPost.value && isWithinEditWindow(Date.parse(props.post.timestamp))
  )
  /** Можно ли репостить (не показываем для удалённого оригинала). */
  const canRepost = computed<boolean>(() => !props.post.repostDeleted)

  function openRepostWithText(repostText: string): void {
    modalStore.openPostComposerModal({ mode: 'repost', source: props.post, repostText })
  }

  // ── «В коллекцию» / «В плейлист»: личные списки и свои коллекции ──────
  // Элемент коллекции — txid первой публикации; репост собирают как обычный пост.
  const canAddToList = computed<boolean>(() => !!props.post.txid)
  const addToListLabel = computed<string>(() =>
    props.post.type === 'video' || props.post.type === 'audio'
      ? t('collections.toPlaylistAction')
      : t('collections.toCollectionAction')
  )
  function openAddToList(): void {
    requireAuth(() =>
      useAddToListStore().open({
        postId: props.post.txid!,
        type: props.post.type ?? '',
        title: decodedTitle.value || boostPreview.value,
      })
    )
  }
  function openEdit(): void {
    modalStore.openPostComposerModal({ mode: 'edit', source: props.post })
  }

  // ── Удаление своего поста (contentDelete) ───────────────────────────
  // txid || hash || id — общий с оценкой (K5), удалением и жалобой.
  const postId = computed<string>(() => getPostShareId(props.post))
  /** Записи аудио-поста, когда их больше одной. */
  const audios = computed(() => postAudios(props.post))
  /** Опрос поста — в настройках `s.poll` (helpers/content/poll.ts). */
  const poll = computed(() => parsePoll(props.post.settings?.poll))
  // Удалять можно только при наличии реального txid/hash поста — числовой
  // surrogate-id не годится для contentDelete (хеш не совпадёт с оригиналом).
  const canDelete = computed<boolean>(() => !!(props.post.txid || props.post.hash))
  const { deleting, deleted, confirmDelete } = usePostDelete(
    () => postId.value,
    onDeleted,
    ask,
    () => isOwnPost.value && canDelete.value && !props.post.pending
  )

  // ── Жалоба на чужой пост (modFlag) ──────────────────────────────────
  // Доступна авторизованному пользователю на не-свой пост с реальным txid/hash.
  const canReport = computed<boolean>(
    () =>
      !isOwnPost.value &&
      !!authStore.getUserAddress &&
      !!props.post.author?.address &&
      !!(props.post.txid || props.post.hash)
  )

  function onReportPost(): void {
    if (!props.post.author?.address) return
    useReportStore().open({
      contentHash: postId.value,
      authorAddress: props.post.author.address,
      type: 'post',
    })
  }

  // ── Блокировка автора ───────────────────────────────────────────────
  // Как в меню поста старого клиента: чужой пост, человек вошёл. После блокировки
  // пост пропадает из лент (use-blocked-authors), на странице поста — остаётся.
  const canBlockAuthor = computed<boolean>(
    () => !isOwnPost.value && !!authStore.getUserAddress && !!props.post.author?.address
  )
  const isAuthorBlocked = computed<boolean>(() =>
    useUserRelationsStore().isBlocked(props.post.author?.address ?? '')
  )
  const { toggleBlock } = useRelationActions(ask)

  function onBlockAuthor(): void {
    const address = props.post.author?.address
    if (address) toggleBlock(address)
  }

  // ── «В блокчейне» ───────────────────────────────────────────────────
  // По txid первой публикации: правки пишутся под ним же.
  function openChainInfo(): void {
    if (isTxid(props.post.txid)) useChainInfoStore().open({ kind: 'post', txid: props.post.txid })
  }

  // ── Закрепить в профиле ─────────────────────────────────────────────
  // Как в меню поста старого клиента: свой опубликованный пост встаёт первым в
  // профиле (поле `pin` настроек аккаунта). Закреплён может быть один пост.
  const pinnedPosts = usePinnedPostsStore()
  const canPin = computed<boolean>(
    () => isOwnPost.value && !props.post.pending && isTxid(props.post.txid)
  )
  const isPinned = computed<boolean>(
    () => canPin.value && pinnedPosts.pinOf(authStore.getUserAddress || '') === props.post.txid
  )
  const pinning = ref(false)

  async function togglePin(): Promise<void> {
    const txid = props.post.txid
    if (!txid || !canPin.value || pinning.value || pinnedPosts.saving) return
    const owner = authStore.getUserAddress
    const unpin = isPinned.value
    pinning.value = true
    try {
      await pinnedPosts.setPin(unpin ? '' : txid, txid)
      if (owner !== authStore.getUserAddress) return
      appToast.success({ message: unpin ? t('postCard.unpinDone') : t('postCard.pinDone') })
    } catch (e) {
      if (owner !== authStore.getUserAddress) return
      appToast.error({
        message: unpin ? t('postCard.unpinFailed') : t('postCard.pinFailed'),
        description: userErrorText(e, '') || undefined,
      })
    } finally {
      pinning.value = false
    }
  }

  // ── Продвижение за PKOIN (буст) ─────────────────────────────────────
  // Как у старого клиента — у любого опубликованного поста, своего и чужого.
  // Гостю сначала окно входа, потом само окно продвижения.
  const canBoost = computed<boolean>(() => !!(props.post.txid || props.post.hash))

  /** Какой пост продвигаем: заголовок или начало текста. */
  const boostPreview = computed<string>(() => {
    const text = (
      decodeUrlEncoded(props.post.title || '') || decodeUrlEncoded(props.post.content || '')
    )
      .replace(/\s+/g, ' ')
      .trim()
    return text.length > 90 ? `${text.slice(0, 89)}…` : text
  })

  function openBoost(): void {
    requireAuth(() =>
      useBoostStore().open({
        postId: postId.value,
        language: props.post.language,
        preview: boostPreview.value,
      })
    )
  }

  // ── Внешний шаринг поста ────────────────────────────────────────────
  const shareMenuOpen = ref(false)
  // Меню своего поста: закреплён ли он, узнаём, когда меню открыли.
  watch(shareMenuOpen, (open) => {
    if (open && canPin.value) void pinnedPosts.ensure(authStore.getUserAddress || '')
  })
  // Ссылка уходит наружу, поэтому origin — публичный: в Tauri свой origin
  // выглядит как `tauri://localhost`, в Capacitor — `https://localhost` (S20).
  const postUrl = computed<string>(() => publicPostUrl(postId.value))
  /** В чат — опубликованный пост: у неотправленного txid ещё нет. */
  const chatLink = computed<string>(() =>
    isTxid(postId.value) ? chatLinks.post(postId.value) : ''
  )

  const embedCode = computed<string>(() => (postId.value ? publicEmbedCode(postId.value) : ''))
  const shareText = computed<string>(
    () => decodeUrlEncoded(props.post.title || '') || props.post.author?.name || 'Bastyon'
  )

  /** Средний рейтинг в звёздах (0-5). */
  const averageRating = computed<number>(() =>
    calculateAverageRating(props.post.ratingStars, props.post.scoreSum, props.post.scoreCnt)
  )

  const decodedTitle = computed<string>(() => decodeUrlEncoded(props.post.title || ''))

  return {
    isOwnPost,
    canEdit,
    canRepost,
    openRepost: () => openRepostWithText(''),
    openRepostWithText,
    canAddToList,
    addToListLabel,
    openAddToList,
    openEdit,
    postId,
    audios,
    poll,
    canDelete,
    deleting,
    deleted,
    confirmDelete,
    canReport,
    onReportPost,
    canBlockAuthor,
    isAuthorBlocked,
    onBlockAuthor,
    openChainInfo,
    canPin,
    isPinned,
    togglePin,
    pinning: computed(() => pinning.value || pinnedPosts.saving),
    canBoost,
    openBoost,
    shareMenuOpen,
    postUrl,
    chatLink,
    embedCode,
    shareText,
    averageRating,
    decodedTitle,
  }
}
