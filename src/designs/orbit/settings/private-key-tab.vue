<script setup lang="ts">
import { Copy } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { getVaultStatus } from '@/blockchain/storage'
import { usePrivateKeyReveal } from '@/features/settings/use-private-key-reveal'
import { useAppLockStore } from '@/stores/app-lock-store'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import TopicLink from '../help/topic-link.vue'
import AppLockSection from './app-lock-section.vue'
import SecuritySection from './security-section.vue'
const { t } = useI18n()
const auth = useAuthStore()
const lock = useAppLockStore()
const ready = ['unlocked', 'degraded-fingerprint'].includes(getVaultStatus())
const {
  pkConfirmVisible,
  pkRevealed,
  pkLoading,
  pkMnemonic,
  pkPrivateKeyHex,
  pkShowConfirm,
  pkCancelConfirm,
  pkConfirmAndReveal,
  pkHide,
  pkCopyMnemonic,
  pkCopyKey,
} = usePrivateKeyReveal()
</script>
<template>
  <h2>{{ t('settings.privateKey.title') }}<TopicLink topic="recovery-phrase" /></h2>
  <p v-if="!auth.isUserAuthenticated || !auth.getUserAddress">
    {{ t('accountMsg.noActiveAccount') }}
  </p>
  <p v-else-if="!ready || lock.locked">{{ t('appLock.unavailable') }}</p>
  <template v-else>
    <section class="card">
      <p class="warning">
        {{
          t(
            pkRevealed
              ? 'settings.privateKey.warningRevealed'
              : 'settings.privateKey.warningInitial'
          )
        }}
      </p>
      <template v-if="pkRevealed">
        <div v-if="pkMnemonic" class="secret">
          <div class="bar">
            <strong>{{ t('settings.privateKey.seedPhrase') }}</strong
            ><OrbitButton
              variant="soft"
              :icon-label="t('settings.privateKey.copySeed')"
              @click="pkCopyMnemonic"
              ><Copy :size="18"
            /></OrbitButton>
          </div>
          <code>{{ pkMnemonic }}</code>
        </div>
        <div v-if="pkPrivateKeyHex" class="secret">
          <div class="bar">
            <strong>{{ t('settings.privateKey.keyHex') }}</strong
            ><OrbitButton
              variant="soft"
              :icon-label="t('settings.privateKey.copyKey')"
              @click="pkCopyKey"
              ><Copy :size="18"
            /></OrbitButton>
          </div>
          <code>{{ pkPrivateKeyHex }}</code>
        </div>
        <OrbitButton @click="pkHide">{{ t('settings.privateKey.hide') }}</OrbitButton>
      </template>
      <OrbitButton v-else :busy="pkLoading" @click="pkShowConfirm">{{
        t(pkLoading ? 'settings.privateKey.loading' : 'settings.privateKey.show')
      }}</OrbitButton>
    </section>
    <OrbitDialog
      :open="pkConfirmVisible"
      :title="t('settings.privateKey.confirmTitle')"
      @update:open="pkCancelConfirm"
    >
      <p>{{ t('settings.privateKey.confirmText') }}</p>
      <template #actions>
        <OrbitButton variant="ghost" @click="pkCancelConfirm">{{ t('common.cancel') }}</OrbitButton>
        <OrbitButton variant="danger" @click="pkConfirmAndReveal">{{
          t('settings.privateKey.confirmReveal')
        }}</OrbitButton>
      </template>
    </OrbitDialog>
    <AppLockSection />
    <SecuritySection />
  </template>
</template>
