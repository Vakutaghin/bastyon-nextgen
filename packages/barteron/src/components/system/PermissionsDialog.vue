<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMarketI18n as useI18n } from '../../i18n'
import { useSessionStore } from '../../stores/session'
import { useUiStore } from '../../stores/ui'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import SystemState from './SystemState.vue'

/**
 * «Нужны разрешения» (s8-system-desktop): the user turned a permission off in
 * Bastyon, and only Bastyon's app settings turn it back on (old
 * `dialogLabels.disabled_permissions`, `helpers.opensettings`).
 */
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const session = useSessionStore()
const ui = useUiStore()

const failed = ref(false)
watch(open, () => {
  failed.value = false
})

const list = computed(() =>
  ui.permissions.map((p) => t(`system.permissions.names.${p}`)).join(', ')
)

async function settings() {
  const sdk = session.sdk
  try {
    if (!sdk) throw new Error('settings_unavailable')
    await sdk.helpers.opensettings()
  } catch {
    if (open.value && session.sdk === sdk) failed.value = true
    return
  }
  if (session.sdk !== sdk) return
  open.value = false
  // The user may have switched access on there.
  void session.loadAccount()
}
</script>

<template>
  <UiDialog v-model:open="open" :title="t('system.permissions.title')" hide-title :width="440">
    <SystemState
      bare
      kind="permissions"
      icon="lock"
      tone="warning"
      :notes="failed ? [{ ok: false, text: t('native.settingsError') }] : []"
      :title="t('system.permissions.title')"
      :text="t('system.permissions.text', { list })"
    >
      <UiButton block external data-testid="permissions-settings" @click="settings">{{
        t('system.permissions.settings')
      }}</UiButton>
      <UiButton variant="ghost" block @click="open = false">{{ t('system.notNow') }}</UiButton>
    </SystemState>
  </UiDialog>
</template>
