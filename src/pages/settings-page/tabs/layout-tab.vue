<template>
  <SC_SettingsSectionTitle
    >{{ t('settings.layout.headerTitle') }} <HelpLink topic="settings#layout"
  /></SC_SettingsSectionTitle>
  <SC_LayoutHint>{{ t('settings.layout.headerHint') }}</SC_LayoutHint>
  <LayoutEditor
    :title="t('settings.layout.headerTitle')"
    :entries="layout.headerLayout"
    :items="HEADER_ITEMS"
    :reason-of="reasonOf"
    :note-of="headerNote"
    :customized="layout.customized.header"
    data-testid="layout-header"
    @toggle="(id, visible) => layout.setVisible('header', id, visible)"
    @move="(from, to) => layout.move('header', from, to)"
    @reset="layout.reset('header')"
  />

  <SC_SettingsSectionTitle>{{ t('settings.layout.menuTitle') }}</SC_SettingsSectionTitle>
  <SC_LayoutHint>{{ t('settings.layout.menuHint') }}</SC_LayoutHint>
  <LayoutEditor
    :title="t('settings.layout.menuTitle')"
    :entries="layout.menuLayout"
    :items="MENU_ITEMS"
    :reason-of="reasonOf"
    :note-of="menuNote"
    :locked-of="(id) => isLockedMenuItem(id as MenuItemId)"
    :customized="layout.customized.menu"
    data-testid="layout-menu"
    @toggle="(id, visible) => layout.setVisible('menu', id, visible)"
    @move="(from, to) => layout.move('menu', from, to)"
    @reset="layout.reset('menu')"
  />

  <SC_SettingsSectionTitle>{{ t('settings.layout.sidebarTitle') }}</SC_SettingsSectionTitle>
  <SC_LayoutHint>{{ t('settings.layout.sidebarHint') }}</SC_LayoutHint>
  <LayoutEditor
    :title="t('settings.layout.sidebarTitle')"
    :entries="layout.sidebarLayout"
    :items="SIDEBAR_ITEMS"
    :reason-of="reasonOf"
    :note-of="sidebarNote"
    :customized="layout.customized.sidebar"
    data-testid="layout-sidebar"
    @toggle="(id, visible) => layout.setVisible('sidebar', id, visible)"
    @move="(from, to) => layout.move('sidebar', from, to)"
    @reset="layout.reset('sidebar')"
  />

  <SC_SettingsSectionTitle>{{ t('settings.layout.blocksTitle') }}</SC_SettingsSectionTitle>
  <SC_LayoutHint>{{ t('settings.layout.blocksHint') }}</SC_LayoutHint>
  <LayoutEditor
    :title="t('settings.layout.blocksTitle')"
    :entries="layout.blocksLayout"
    :items="SIDEBAR_BLOCKS"
    :reason-of="reasonOf"
    :note-of="blockNote"
    :customized="layout.customized.blocks"
    data-testid="layout-blocks"
    @toggle="toggleBlock"
    @move="(from, to) => layout.move('blocks', from, to)"
    @reset="layout.reset('blocks')"
  />
</template>

<script setup lang="ts">
import type { MenuItemId } from '@/stores/header-layout'
import {
  HEADER_ITEMS,
  MENU_ITEMS,
  SIDEBAR_BLOCKS,
  SIDEBAR_ITEMS,
} from '@/b-components/header/header-layout/layout-items'
import LayoutEditor from './layout-editor.vue'
import { SC_LayoutHint } from './layout-editor.styled'
import { SC_SettingsSectionTitle } from '../settings-page.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useLayoutTab } from '@/features/settings/use-layout-tab'
const {
  t,
  layout,
  reasonOf,
  headerNote,
  menuNote,
  sidebarNote,
  blockNote,
  toggleBlock,
  isLockedMenuItem,
} = useLayoutTab()
</script>
