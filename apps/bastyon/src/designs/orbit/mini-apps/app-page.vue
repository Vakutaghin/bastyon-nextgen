<script setup lang="ts">
import { useMiniAppPage } from '@/features/mini-apps/use-mini-app-page'
import EmbeddedRoot from '@/integrations/barteron/embedded-root.vue'
import { SC_ClosePetal, SC_ClosePetalIcon, SC_ClosePetalLabel } from '@/styles/close-petal.styled'
import { X } from '@lucide/vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_App } from './styled'
import AppFrame from './app-frame.vue'
const {
  t,
  app,
  appId,
  innerPath,
  initializing,
  resolving,
  embedded,
  openWeb,
  invalidMarket,
  showHint,
  broken,
  askClose,
  leave,
} = useMiniAppPage()
</script>
<template>
  <SC_App :aria-label="app?.manifest.name || t('miniapps.appFallbackName')">
    <SC_ClosePetal
      v-if="embedded"
      type="button"
      :class="{ open: showHint }"
      data-testid="miniapp-close"
      :title="app ? t('miniapps.closeAppTitle', { name: app.manifest.name }) : t('miniapps.close')"
      @click="askClose"
    >
      <SC_ClosePetalIcon><X :size="16" /></SC_ClosePetalIcon>
      <SC_ClosePetalLabel>{{ t('miniapps.close') }}</SC_ClosePetalLabel>
    </SC_ClosePetal>
    <OrbitButton
      v-else
      class="exit"
      :class="{ hint: showHint }"
      variant="soft"
      data-testid="miniapp-close"
      :title="app ? t('miniapps.closeAppTitle', { name: app.manifest.name }) : t('miniapps.close')"
      :aria-label="t('miniapps.close')"
      @click="askClose"
    >
      <X :size="20" /><span>{{ t('miniapps.close') }}</span>
    </OrbitButton>

    <EmbeddedRoot v-if="embedded" @web="openWeb" @close="askClose" @broken="broken = $event" />
    <div v-else-if="initializing" role="status">{{ t('miniapps.loading') }}</div>
    <div v-else-if="invalidMarket" role="alert">{{ t('miniapps.appNotFound') }}</div>
    <AppFrame
      v-else
      :key="appId"
      :app-id="appId"
      :inner-path="innerPath"
      :resolving="resolving"
      @broken="broken = $event"
      @leave="leave"
    />
  </SC_App>
</template>
