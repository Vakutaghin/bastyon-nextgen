<template>
  <Modal
    :open="modalStore.vaultUnlock.isOpen"
    :width="420"
    :centered="true"
    :closable="false"
    :mask-closable="false"
    :keyboard="false"
    ignore-back
    :footer="null"
  >
    <template #title>{{ isReset ? t('vault.resetTitle') : t('vault.unlockTitle') }}</template>

    <SC_VaultBody v-if="isReset">
      <SC_VaultPrompt>{{ t('vault.resetBody') }}</SC_VaultPrompt>
      <SC_VaultPrompt v-if="issue">{{ t('vault.diagnostic', { code: issue }) }}</SC_VaultPrompt>
      <SC_VaultError v-if="error" role="alert">{{ error }}</SC_VaultError>
      <SC_ModalActions>
        <Button
          type="primary"
          block
          :loading="submitting"
          :disabled="submitting"
          @click="onRetry"
          >{{ t('vault.retry') }}</Button
        >
        <Button block :disabled="submitting" @click="onLater">{{ t('vault.resetLater') }}</Button>
      </SC_ModalActions>
      <SC_VaultForgot v-if="canReset" type="button" :disabled="submitting" @click="onForgot">{{
        t('vault.restoreWithMnemonic')
      }}</SC_VaultForgot>
    </SC_VaultBody>

    <SC_VaultBody v-else>
      <SC_VaultPrompt>{{ t('vault.unlockPrompt') }}</SC_VaultPrompt>

      <Input
        v-model:value="pw"
        type="password"
        :placeholder="t('vault.passphrasePlaceholder')"
        :disabled="submitting || cooldownLeft > 0"
        autofocus
        @press-enter="onSubmit"
      />

      <SC_VaultError v-if="cooldownLeft > 0">
        {{ t('vault.cooldown', { sec: cooldownLeft }) }}
      </SC_VaultError>
      <SC_VaultError v-else-if="error">{{ error }}</SC_VaultError>

      <SC_ModalActions>
        <Button
          type="primary"
          block
          :loading="submitting"
          :disabled="!pw || cooldownLeft > 0"
          @click="onSubmit"
        >
          {{ t('vault.unlock') }}
        </Button>
      </SC_ModalActions>

      <SC_VaultForgot type="button" :disabled="submitting" @click="onForgot">{{
        t('vault.forgot')
      }}</SC_VaultForgot>
    </SC_VaultBody>
  </Modal>
</template>

<script setup lang="ts">
import Input from '@/components/input'
import Button from '@/components/button'
import Modal, { SC_ModalActions } from '@/components/modal'
import { SC_VaultBody, SC_VaultPrompt, SC_VaultError, SC_VaultForgot } from './styled'
import { useVaultUnlock } from '@/features/auth/use-vault-unlock'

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
