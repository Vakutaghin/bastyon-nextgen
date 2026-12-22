<template>
  <div>
    <SC_LayoutList ref="listRef" :aria-label="title">
      <SC_LayoutRow
        v-for="(entry, index) in entries"
        :key="entry.id"
        :data-layout-id="entry.id"
        :class="{ dragging: dragIndex === index, off: !entry.visible || !!reasonOf(entry.id) }"
      >
        <SC_DragHandle
          type="button"
          :aria-label="t('settings.layout.handle', { name: labelOf(entry.id) })"
          :aria-describedby="hintId"
          @pointerdown="onPointerDown($event, index)"
          @keydown="onHandleKey($event, index)"
        >
          <DragHandleIcon />
        </SC_DragHandle>
        <SC_RowIcon class="layout-row-icon" aria-hidden="true">
          <component :is="items[entry.id]!.icon" />
        </SC_RowIcon>
        <SC_RowText>
          <SC_RowLabel class="layout-row-label">{{ labelOf(entry.id) }}</SC_RowLabel>
          <SC_RowNote v-if="noteFor(entry.id)">{{ noteFor(entry.id) }}</SC_RowNote>
        </SC_RowText>
        <Switch
          :checked="entry.visible && !reasonOf(entry.id)"
          :disabled="!!reasonOf(entry.id) || !!lockedOf?.(entry.id)"
          :aria-label="t('settings.layout.show', { name: labelOf(entry.id) })"
          @change="emit('toggle', entry.id, Boolean($event))"
        />
      </SC_LayoutRow>
    </SC_LayoutList>

    <SC_LayoutFooter>
      <span :id="hintId">{{ t('settings.layout.dragHint') }}</span>
      <SC_ResetButton type="button" :disabled="!customized" @click="emit('reset')">
        {{ t('settings.layout.reset') }}
      </SC_ResetButton>
    </SC_LayoutFooter>

    <!-- Куда встал пункт после стрелки — для экранного диктора. -->
    <span class="visually-hidden" aria-live="polite">{{ announcement }}</span>
  </div>
</template>

<script setup lang="ts">
import Switch from '@/components/switch'
import { DragHandleIcon } from '@/components/icons'
import type { LayoutItemMeta } from '@/b-components/header/header-layout/layout-items'
import {
  SC_DragHandle,
  SC_LayoutFooter,
  SC_LayoutList,
  SC_LayoutRow,
  SC_ResetButton,
  SC_RowIcon,
  SC_RowLabel,
  SC_RowNote,
  SC_RowText,
} from './layout-editor.styled'
const props = defineProps<{
  title: string
  entries: LayoutEntry[]
  items: Record<string, LayoutItemMeta>
  /** i18n-ключ причины, почему пункта на этой платформе нет; null — есть. */
  reasonOf: (id: string) => string | null
  /** Пояснение к пункту (i18n-ключ), когда причины нет. */
  noteOf?: (id: string) => string | null
  lockedOf?: (id: string) => boolean
  /** Есть своя раскладка — «Вернуть по умолчанию» доступна. */
  customized: boolean
}>()
const emit = defineEmits<{
  toggle: [id: string, visible: boolean]
  move: [from: number, to: number]
  reset: []
}>()
import type { LayoutEntry } from '@/stores/header-layout'
import { useLayoutEditor } from '@/features/settings/use-layout-editor'
const { t, hintId, labelOf, noteFor, dragIndex, onPointerDown, announcement, onHandleKey } =
  useLayoutEditor(props, emit)
</script>
