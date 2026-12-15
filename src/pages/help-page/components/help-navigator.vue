<template>
  <SC_Tabs role="tablist" :aria-label="t('help.title')">
    <SC_Tab
      v-for="tab in TABS"
      :key="tab"
      type="button"
      role="tab"
      :class="{ active: page.tab.value === tab }"
      :aria-selected="page.tab.value === tab"
      :aria-label="t(`help.tabs.${tab}`)"
      :title="t(`help.tabs.${tab}`)"
      @click="page.tab.value = tab"
    >
      <HelpContentsIcon v-if="tab === 'contents'" />
      <HelpIndexIcon v-else-if="tab === 'index'" />
      <SearchOutlined v-else-if="tab === 'search'" />
      <StarOutlined v-else />
      <span class="tab-label">{{ t(`help.tabs.${tab}`) }}</span>
    </SC_Tab>
  </SC_Tabs>
  <SC_Pane role="tabpanel">
    <SC_List v-if="page.tab.value === 'contents'">
      <HelpTocNode v-for="node in toc" :key="node.id" :node="node" />
    </SC_List>
    <HelpIndexPane v-else-if="page.tab.value === 'index'" />
    <HelpSearchPane v-else-if="page.tab.value === 'search'" />
    <HelpFavoritesPane v-else />
  </SC_Pane>
</template>

<script setup lang="ts">
// Навигатор справки — левая панель окна CHM: «Содержание», «Указатель»,
// «Поиск», «Избранное».
import { useHelpContents } from '@/features/help/use-help-contents'
import { useI18n } from 'vue-i18n'
import { HelpContentsIcon, HelpIndexIcon, SearchOutlined, StarOutlined } from '@/components/icons'
import type { HelpTab } from '@/features/help/use-help-page'
import { useHelpPageContext } from '@/features/help/use-help-page'
import { SC_List, SC_Pane, SC_Tab, SC_Tabs } from '../help-page.styled'
import HelpFavoritesPane from './help-favorites-pane.vue'
import HelpIndexPane from './help-index-pane.vue'
import HelpSearchPane from './help-search-pane.vue'
import HelpTocNode from './help-toc-node.vue'

const TABS: HelpTab[] = ['contents', 'index', 'search', 'favorites']

const { t } = useI18n()
const page = useHelpPageContext()

const toc = useHelpContents()
</script>
