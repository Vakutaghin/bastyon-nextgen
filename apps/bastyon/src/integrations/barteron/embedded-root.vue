<script setup lang="ts">
import { barteron } from '@nextgen/barteron/identity'
import { SC_Market } from './styled'
import { useMarketAccess } from './use-market-access'
import { useEmbeddedRoot } from './use-embedded-root'

const emit = defineEmits<{ close: []; web: []; broken: [value: boolean] }>()
const access = useMarketAccess()
const { root, component, error, loading, retry, canOpenWeb, openWeb, t } = useEmbeddedRoot(emit)
</script>

<template>
  <SC_Market ref="section" data-barteron data-own-hotkeys tabindex="-1" :aria-label="barteron.name">
    <div v-if="error" role="alert" class="market-status">
      <p>{{ t(error, { name: barteron.name }) }}</p>
      <button type="button" @click="retry">{{ t('help.retry') }}</button>
      <template v-if="canOpenWeb">
        <p>{{ t('miniapps.marketWebWarning', { site: barteron.scope }) }}</p>
        <button type="button" @click="openWeb">{{ t('miniapps.marketWeb') }}</button>
      </template>
    </div>
    <div v-else-if="loading" role="status" class="market-status">{{ t('miniapps.loading') }}</div>
    <component
      :is="component"
      v-if="component && root && access && !error"
      :root="root"
      :access="access"
      @ready="loading = false"
    />
  </SC_Market>
</template>
