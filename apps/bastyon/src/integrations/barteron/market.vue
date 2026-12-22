<script setup lang="ts">
import type { MarketAccess } from './use-market-access'
import { useEmbeddedBarteron } from './use-embedded-barteron'
import { Marketplace } from '@nextgen/barteron/embedded'

const props = defineProps<{ root: HTMLElement; access: MarketAccess }>()
const emit = defineEmits<{ ready: [] }>()
const { ready, readOnly, home, t } = useEmbeddedBarteron(props.root, props.access, () =>
  emit('ready')
)
</script>

<template>
  <div class="market-screen">
    <Marketplace v-if="ready && !readOnly" />
    <div v-else-if="readOnly" class="market-status" role="status">
      <p>{{ t('miniapps.marketReadOnly') }}</p>
      <button type="button" @click="home">{{ t('miniapps.marketHome') }}</button>
    </div>
  </div>
</template>
