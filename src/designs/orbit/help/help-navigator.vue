<script setup lang="ts">
import { ref } from 'vue'
import { BookOpen, ListOrdered, Search, Star } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useHelpPageContext, type HelpTab } from '@/features/help/use-help-page'
import { useHelpContents } from '@/features/help/use-help-contents'
import HelpTocNode from './help-toc-node.vue'
import HelpSearch from './help-search.vue'
import HelpIndex from './help-index.vue'
import HelpFavorites from './help-favorites.vue'
import { SC_Navigator } from './styled'
const { t } = useI18n()
const { tab } = useHelpPageContext()
const toc = useHelpContents()
const tabs = { contents: BookOpen, index: ListOrdered, search: Search, favorites: Star }
const keys = Object.keys(tabs) as HelpTab[]
const bar = ref<HTMLElement | null>(null)
function move(step: number) {
  tab.value = keys[(keys.indexOf(tab.value) + step + keys.length) % keys.length]!
  bar.value?.querySelectorAll('button')[keys.indexOf(tab.value)]?.focus()
}
</script>
<template>
  <SC_Navigator>
    <div
      role="tablist"
      ref="bar"
      :aria-label="t('help.title')"
      @keydown.left.prevent="move(-1)"
      @keydown.right.prevent="move(1)"
    >
      <button
        v-for="key in keys"
        :key="key"
        type="button"
        role="tab"
        :aria-selected="tab === key"
        :tabindex="tab === key ? 0 : -1"
        :title="t('help.tabs.' + key)"
        @click="tab = key"
      >
        <component :is="tabs[key]" :size="19" />{{ t('help.tabs.' + key) }}
      </button>
    </div>
    <div role="tabpanel" :aria-label="t('help.tabs.' + tab)" :key="tab">
      <ul v-if="tab === 'contents'">
        <HelpTocNode v-for="node in toc" :key="node.id" :node="node" />
      </ul>
      <HelpSearch v-else-if="tab === 'search'" />
      <HelpIndex v-else-if="tab === 'index'" />
      <HelpFavorites v-else />
    </div>
  </SC_Navigator>
</template>
