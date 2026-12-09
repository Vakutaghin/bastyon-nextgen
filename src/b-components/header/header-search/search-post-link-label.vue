<template>
  <SC_ItemPrimary>{{ title }}</SC_ItemPrimary>
  <SC_ItemSecondary v-if="detail">{{ detail }}</SC_ItemSecondary>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePostByTxid } from '@/b-components/messenger/components/post-embed/use-post-by-txid'
import { postVisibilityOf } from '@/helpers/content/post-visibility'
import { postPlainText } from '@/b-components/messenger/lib/channels'
import { searchPostLink } from './search-post-link'
import { SC_ItemPrimary, SC_ItemSecondary } from './styled'

const props = defineProps<{ link: NonNullable<ReturnType<typeof searchPostLink>> }>()
const { t } = useI18n()
const { post, isMissing, isError } = usePostByTxid(computed(() => props.link.txid))
const title = computed(() =>
  props.link.txid
    ? t('search.linkedPost')
    : props.link.bastyon
      ? 'Bastyon'
      : t('articleEditor.link')
)
const detail = computed(() => {
  if (!props.link.txid) return props.link.source
  const target = post.value
  if (target?.repostDeleted || target?.type === 'contentDelete') return t('postCard.repostDeleted')
  if (isMissing.value || isError.value) return t('search.previewUnavailable')
  if (target && postVisibilityOf(target.settings?.f) === 'all') {
    const snippet = (target.title || postPlainText(target)).trim()
    if (snippet && !searchPostLink({ m: snippet })) return snippet.slice(0, 100)
  }
  return props.link.source
})
</script>
