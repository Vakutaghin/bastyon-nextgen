<script setup lang="ts">
import { GripVertical } from '@lucide/vue'
import { useLayoutEditor } from '@/features/settings/use-layout-editor'
import type { LayoutEntry } from '@/stores/header-layout'
import { actions } from '../layout/navigation'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSwitch from '../controls/orbit-switch.vue'
const props = defineProps<{
  kind: string
  title: string
  entries: LayoutEntry[]
  reasonOf: (id: string) => string | null
  noteOf: (id: string) => string | null
  lockedOf: (id: string) => boolean
  customized: boolean
}>()
const emit = defineEmits<{
  toggle: [id: string, visible: boolean]
  move: [from: number, to: number]
  reset: []
}>()
const items = Object.fromEntries(
  Object.entries(actions).map(([id, [labelKey, icon]]) => [
    id,
    {
      icon,
      labelKey:
        props.kind === 'menu' && id === 'collections' ? 'accountMsg.menuCollections' : labelKey,
      label: id === 'tor' || id === 'ipfs' ? labelKey : undefined,
    },
  ])
)
const { t, hintId, labelOf, noteFor, dragIndex, onPointerDown, announcement, onHandleKey } =
  useLayoutEditor(
    {
      get entries() {
        return props.entries
      },
      items,
      reasonOf: props.reasonOf,
      noteOf: props.noteOf,
    },
    emit
  )
</script>
<template>
  <section class="card" :data-testid="'layout-' + kind">
    <div ref="listRef" role="list" :aria-label="title">
      <div
        v-for="(entry, index) in entries"
        :key="entry.id"
        :data-layout-id="entry.id"
        role="listitem"
        class="move"
        :class="{ dragging: dragIndex === index }"
      >
        <button
          type="button"
          class="handle"
          :aria-label="t('settings.layout.handle', { name: labelOf(entry.id) })"
          :aria-describedby="hintId"
          @pointerdown="onPointerDown($event, index)"
          @keydown="onHandleKey($event, index)"
        >
          <GripVertical :size="19" />
        </button>
        <OrbitSwitch
          :label="labelOf(entry.id)"
          :description="noteFor(entry.id)"
          :disabled="!!reasonOf(entry.id) || lockedOf(entry.id)"
          :model-value="entry.visible && !reasonOf(entry.id)"
          @update:model-value="emit('toggle', entry.id, $event)"
        >
          <template #icon><component :is="items[entry.id]!.icon" :size="18" /></template>
        </OrbitSwitch>
      </div>
    </div>
    <div class="bar">
      <small :id="hintId">{{ t('settings.layout.dragHint') }}</small>
      <OrbitButton variant="soft" :disabled="!customized" @click="emit('reset')">{{
        t('settings.layout.reset')
      }}</OrbitButton>
    </div>
    <span class="announcement" aria-live="polite">{{ announcement }}</span>
  </section>
</template>
