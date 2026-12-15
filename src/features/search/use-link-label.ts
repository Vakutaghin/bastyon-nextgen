import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePostByTxid } from '@/features/posts/use-post-by-txid'
import { postVisibilityOf } from '@/helpers/content/post-visibility'
import { postPlainText } from '@/features/messenger/lib/channels'
import { searchPostLink } from './search-post-link'

export function useLinkLabel(link: Ref<NonNullable<ReturnType<typeof searchPostLink>>>) {
  const { t } = useI18n()
  const { post, isDeleted, isMissing, isError } = usePostByTxid(computed(() => link.value.txid))
  const title = computed(() =>
    link.value.txid
      ? t('search.linkedPost')
      : link.value.bastyon
        ? 'Bastyon'
        : t('articleEditor.link')
  )
  const detail = computed(() => {
    if (!link.value.txid) return link.value.source
    const target = post.value
    if (isDeleted?.value || target?.repostDeleted || target?.type === 'contentDelete')
      return t('postCard.repostDeleted')
    if (isMissing.value || isError.value) return t('search.previewUnavailable')
    if (
      target &&
      postVisibilityOf(target.settings?.f) === 'all' &&
      postVisibilityOf(target.repostVisibility) === 'all'
    ) {
      const snippet = (target.title || postPlainText(target)).trim()
      if (snippet && !searchPostLink({ m: snippet })) return snippet.slice(0, 100)
    }
    return link.value.source
  })
  return { title, detail }
}
