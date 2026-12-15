<script setup lang="ts">
import { ArrowLeft, ArrowRight, ChevronRight, Monitor } from '@lucide/vue'
import type { HelpLibrary, HelpTopic } from '@/helpers/help/help-types'
import { useHelpArticle } from '@/features/help/use-help-article'
import HelpBlocks from './help-blocks.vue'
import { SC_Reading } from './reading.styled'

const props = defineProps<{ topic: HelpTopic; library: HelpLibrary; compact?: boolean }>()
const { t, crumbs, prev, next, platforms, titleOf } = useHelpArticle(props)
</script>
<template>
  <SC_Reading :data-compact="compact" data-testid="help-article">
    <nav v-if="!compact" :aria-label="t('help.title')">
      <RouterLink to="/help">{{ library.title }}</RouterLink>
      <template v-for="id of crumbs" :key="id">
        <ChevronRight :size="15" />
        <RouterLink :to="{ name: 'help', params: { topic: id } }">{{ titleOf(id) }}</RouterLink>
      </template>
    </nav>
    <h2 class="headline">{{ topic.title }}</h2>
    <small v-if="platforms"><Monitor :size="16" /> {{ platforms }}</small>
    <p v-if="topic.draft" role="note">{{ t('help.article.draft') }}</p>
    <p v-if="topic.fallback" role="note">{{ t('help.article.fallback') }}</p>
    <HelpBlocks :blocks="topic.blocks" />
    <footer v-if="!compact && (prev || next)">
      <RouterLink v-if="prev" :to="{ name: 'help', params: { topic: prev } }">
        <small><ArrowLeft :size="16" />{{ t('help.article.prev') }}</small
        >{{ titleOf(prev) }}
      </RouterLink>
      <RouterLink v-if="next" :to="{ name: 'help', params: { topic: next } }">
        <small>{{ t('help.article.next') }}<ArrowRight :size="16" /></small>{{ titleOf(next) }}
      </RouterLink>
    </footer>
  </SC_Reading>
</template>
