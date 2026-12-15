// Блоки левой панели под разделами — в порядке и с видимостью из «Шапки и
// панелей» (stores/header-layout). Тот же набор — в боковом меню телефона.

import type { Component } from 'vue'

import type { SidebarBlockId } from '@/stores/header-layout'
import SidebarCategories from './sidebar-categories/sidebar-categories.vue'
import SidebarFeedSettings from './sidebar-feed-settings/sidebar-feed-settings.vue'
import SidebarTags from './sidebar-tags/sidebar-tags.vue'

export const SIDEBAR_BLOCK_COMPONENTS: Record<SidebarBlockId, Component> = {
  feedSettings: SidebarFeedSettings,
  categories: SidebarCategories,
  tags: SidebarTags,
}

export { resetSidebarBlock } from '@/features/settings/reset-sidebar-block'
