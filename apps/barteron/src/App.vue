<script setup lang="ts">
import {
  SystemState,
  VersionConflict,
  isChunkLoadError,
  watchVersionConflict,
  useSessionStore,
  useUiStore,
  UiButton,
  UiSpinner,
  Marketplace,
} from '@nextgen/barteron/ui'
import { defineAsyncComponent, onBeforeUnmount, onErrorCaptured } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
// In the main bundle: when it is needed, other chunks are exactly what fails to load.
// A module of its own: config/roles would bring the guarantor lists into the main bundle.
import { bastyonAppLink } from '@nextgen/barteron/identity'
import { nativeDialog } from './connect'

const DesktopAuthDialog =
  import.meta.env.MODE === 'tauri' || import.meta.env.MODE === 'capacitor'
    ? defineAsyncComponent(() => import('./standalone/DesktopAuthDialog.vue'))
    : null
const session = useSessionStore()
const ui = useUiStore()
const route = useRoute()
const { t } = useI18n()

onBeforeUnmount(watchVersionConflict(useRouter()))
onErrorCaptured((error) => {
  if (isChunkLoadError(error)) ui.versionConflict = true
})

function reload() {
  window.location.reload()
}
</script>

<template>
  <Marketplace v-if="session.status === 'ready'">
    <DesktopAuthDialog v-if="DesktopAuthDialog && nativeDialog?.open.value" :auth="nativeDialog" />
  </Marketplace>

  <main v-else-if="session.status === 'outside'" class="app-state" data-testid="state-outside">
    <SystemState
      kind="outside"
      icon="external"
      tone="primary"
      :title="t('app.outside.title')"
      :text="t('app.outside.text')"
    >
      <UiButton :href="bastyonAppLink(route.fullPath)" external>{{
        t('app.outside.open')
      }}</UiButton>
    </SystemState>
  </main>

  <main v-else-if="session.status === 'failed'" class="app-state" data-testid="state-failed">
    <!-- s8-system-desktop «SDK не загрузился». -->
    <SystemState
      kind="sdk"
      icon="error"
      tone="danger"
      :title="t('app.failed.title')"
      :text="session.failReason === 'script' ? t('app.failed.script') : t('app.failed.timeout')"
    >
      <UiButton icon="retry" data-testid="state-retry" @click="reload">{{
        t('app.failed.retry')
      }}</UiButton>
      <UiButton variant="ghost" :href="bastyonAppLink(route.fullPath)" external>{{
        t('app.failed.open')
      }}</UiButton>
    </SystemState>
  </main>

  <main v-else class="app-state app-state--wait" data-testid="state-connecting">
    <UiSpinner :size="28" />
    <span>{{ t('app.connecting') }}</span>
  </main>

  <VersionConflict v-if="ui.versionConflict" />
</template>

<style scoped>
.app-state {
  box-sizing: border-box;
  min-height: 100vh;
  padding: 48px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: var(--page);
}

.app-state--wait {
  color: var(--text2);
  font-size: 15px;
}
</style>
