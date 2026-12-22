import { computed, ref, toRef, watch } from 'vue'
import { resolveImageUrl } from '@/helpers/common/url-transformer'
import { formatDateTimeFull } from '@/helpers/common/date-formatter'
import { usePostByTxid } from '@/features/posts/use-post-by-txid'
import { usePostRestriction } from '@/features/posts/use-post-restriction'
import { postVisibilityOf } from '@/helpers/content/post-visibility'
import { usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
import { toBasytonHttpsUrl, type BastyonLinkTarget } from '@/helpers/common/bastyon-link'
import { postPlainText } from '@/features/messenger/lib/channels'
export function useLinkedPost(props: { target: BastyonLinkTarget }) {
  const txidRef = toRef(() => props.target.txid)
  const { post, isDeleted, isLoading, isError, isMissing } = usePostByTxid(txidRef)

  const isVideoTarget = computed(() => props.target.isVideo)

  // Видимость — как в ленте: пост для подписчиков или платных подписчиков
  // показывает текст и картинку только тем, кому он открыт.
  const restrictionOf = usePostRestriction()
  const restriction = computed(() => {
    const p = post.value
    if (!p) return null
    return (
      restrictionOf(p.author?.address, p.settings?.f)?.reason ??
      restrictionOf(p.repostAuthor?.address, p.repostVisibility)?.reason ??
      null
    )
  })
  const paidSubscriptions = usePaidSubscriptionsStore()
  watch(post, (p) => {
    const authors = [p?.author?.address, p?.repostAuthor?.address].filter(
      (a, i): a is string =>
        !!a && postVisibilityOf(i === 0 ? p?.settings?.f : p?.repostVisibility) === 'paid'
    )
    if (!authors.length) return
    for (const author of authors) void paidSubscriptions.ensurePrice(author)
    void paidSubscriptions.ensureMyPayments()
  })

  const shortTxid = computed(() => {
    const txid = props.target.txid
    return `${txid.slice(0, 6)}…${txid.slice(-4)}`
  })

  const httpsUrl = computed(() => toBasytonHttpsUrl(props.target))

  const avatarFailed = ref(false)
  const avatarUrl = computed<string | undefined>(() => {
    if (!post.value?.author?.avatar) return undefined
    return resolveImageUrl(post.value.author.avatar) || undefined
  })

  const thumbnailUrl = computed<string | undefined>(() => {
    if (!post.value) return undefined
    const firstImage = post.value.images?.[0]
    if (firstImage) return resolveImageUrl(firstImage) || undefined
    return undefined
  })

  const thumbAspect = computed<string>(() => {
    return isVideoTarget.value ? '16 / 9' : '4 / 3'
  })

  const formattedDate = computed<string>(() => {
    if (!post.value?.timestamp) return ''
    const ts = Math.floor(new Date(post.value.timestamp).getTime() / 1000)
    return formatDateTimeFull(ts) || ''
  })

  /**
   * Превью текста одной строкой, до ~200 знаков. У статьи текст — блоки
   * Editor.js: раньше в превью попадал их JSON (`{"time":…,"blocks":…`).
   */
  const snippet = computed<string>(() => {
    if (!post.value) return ''
    let text = postPlainText(post.value)
    // Статья часто начинается своим же заголовком — он уже стоит над превью.
    const title = post.value.title?.trim()
    if (title && text.startsWith(title)) text = text.slice(title.length).trim()
    if (text.length <= 200) return text
    return text.slice(0, 200).trimEnd() + '…'
  })

  return {
    post,
    isDeleted,
    isLoading,
    isError,
    isMissing,
    isVideoTarget,
    restriction,
    shortTxid,
    httpsUrl,
    avatarFailed,
    avatarUrl,
    thumbnailUrl,
    thumbAspect,
    formattedDate,
    snippet,
  }
}
