<template>
  <slot v-if="items[0]" :key="items[0].url" :item="items[0]" :first="true" />
  <SC_Toggle
    v-if="items.length > 1"
    type="button"
    :aria-expanded="expanded"
    @click.stop="expanded = !expanded"
  >
    {{ expanded ? t('common.collapseLinks') : t('common.moreLinks', { count: items.length - 1 }) }}
  </SC_Toggle>
  <template v-if="expanded">
    <slot v-for="item in items.slice(1)" :key="item.url" :item="item" :first="false" />
  </template>
</template>

<script setup lang="ts" generic="T extends { url: string }">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { SC_Toggle } from './styled'

defineProps<{ items: T[] }>()
const expanded = ref(false)
const { t } = useI18n()
</script>
