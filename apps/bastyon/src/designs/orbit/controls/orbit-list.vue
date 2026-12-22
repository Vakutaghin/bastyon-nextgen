<script setup lang="ts" generic="T extends { id: string }">
import { useI18n } from 'vue-i18n'
import { SC_List } from './styled'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'

defineProps<{ label: string; items: readonly T[]; busy?: boolean; error?: string }>()
defineSlots<{ default(props: { item: T }): unknown; empty?(): unknown; retry?(): unknown }>()
const { t } = useI18n()
</script>

<template>
  <SC_List :aria-label="label" :aria-busy="busy || undefined">
    <OrbitSkeleton v-if="busy && !items.length" />
    <ul v-if="items.length" role="list">
      <li v-for="item in items" :key="item.id"><slot :item="item" /></li>
    </ul>
    <p v-else-if="!busy && !error" aria-live="polite">
      <slot name="empty">{{ t('common.noData') }}</slot>
    </p>
    <p v-if="error" role="alert">{{ error }} <slot name="retry" /></p>
  </SC_List>
</template>
