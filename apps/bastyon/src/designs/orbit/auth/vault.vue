<script setup lang="ts">
import { useVaultUnlock } from '@/features/auth/use-vault-unlock'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import { SC_Auth } from './styled'
const {
  t,
  modalStore,
  isReset,
  issue,
  canReset,
  onRetry,
  pw,
  error,
  submitting,
  cooldownLeft,
  onSubmit,
  onLater,
  onForgot,
} = useVaultUnlock()
</script>
<template>
  <OrbitDialog
    placement="form"
    :open="modalStore.vaultUnlock.isOpen"
    :title="t(isReset ? 'vault.resetTitle' : 'vault.unlockTitle')"
    persistent
    ignore-back
  >
    <SC_Auth v-if="isReset">
      <p>{{ t('vault.resetBody') }}</p>
      <small v-if="issue">{{ t('vault.diagnostic', { code: issue }) }}</small>
      <p v-if="error" role="alert">{{ error }}</p>
      <OrbitButton :busy="submitting" :disabled="submitting" @click="onRetry">{{
        t('vault.retry')
      }}</OrbitButton>
      <OrbitButton variant="soft" :disabled="submitting" @click="onLater">{{
        t('vault.resetLater')
      }}</OrbitButton>
      <OrbitButton v-if="canReset" variant="ghost" :disabled="submitting" @click="onForgot">{{
        t('vault.restoreWithMnemonic')
      }}</OrbitButton>
    </SC_Auth>
    <SC_Auth v-else>
      <OrbitField
        v-model="pw"
        type="password"
        autocomplete="current-password"
        :label="t('vault.unlockPrompt')"
        :placeholder="t('vault.passphrasePlaceholder')"
        :disabled="submitting || cooldownLeft > 0"
        :error="cooldownLeft ? t('vault.cooldown', { sec: cooldownLeft }) : error"
        @keyup.enter="onSubmit"
      />
      <OrbitButton :busy="submitting" :disabled="!pw || cooldownLeft > 0" @click="onSubmit">{{
        t('vault.unlock')
      }}</OrbitButton>
      <OrbitButton variant="ghost" :disabled="submitting" @click="onForgot">{{
        t('vault.forgot')
      }}</OrbitButton>
    </SC_Auth></OrbitDialog
  >
</template>
