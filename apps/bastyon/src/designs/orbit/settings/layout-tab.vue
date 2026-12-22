<script setup lang="ts">
import { useLayoutTab } from '@/features/settings/use-layout-tab'
import type { MenuItemId } from '@/stores/header-layout'
import LayoutEditor from './layout-editor.vue'
import TopicLink from '../help/topic-link.vue'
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
const parts = [
  { kind: 'header', entries: 'headerLayout', note: headerNote },
  { kind: 'menu', entries: 'menuLayout', note: menuNote },
  { kind: 'sidebar', entries: 'sidebarLayout', note: sidebarNote },
  { kind: 'blocks', entries: 'blocksLayout', note: blockNote },
] as const
</script>
<template>
  <template v-for="{ kind, note, entries } in parts" :key="kind">
    <h2>
      {{ t('settings.layout.' + kind + 'Title')
      }}<TopicLink v-if="kind === 'header'" topic="settings#layout" />
    </h2>
    <p>{{ t('settings.layout.' + kind + 'Hint') }}</p>
    <LayoutEditor
      :kind="kind"
      :title="t('settings.layout.' + kind + 'Title')"
      :entries="layout[entries]"
      :reason-of="reasonOf"
      :note-of="note"
      :locked-of="(id) => kind === 'menu' && isLockedMenuItem(id as MenuItemId)"
      :customized="layout.customized[kind]"
      @toggle="
        (id, visible) =>
          kind === 'blocks' ? toggleBlock(id, visible) : layout.setVisible(kind, id, visible)
      "
      @move="(from, to) => layout.move(kind, from, to)"
      @reset="layout.reset(kind)"
    />
  </template>
</template>
