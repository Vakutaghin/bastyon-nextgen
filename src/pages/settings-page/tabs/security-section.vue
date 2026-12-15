<template>
  <SC_SecurityCard>
    <SC_SecurityLevel
      >{{ t('vault.security') }}: {{ levelLabel }} <HelpLink topic="device-protection"
    /></SC_SecurityLevel>
    <SC_SecurityDesc>{{ levelDesc }}</SC_SecurityDesc>

    <SC_SecurityActions v-if="!degraded">
      <Button v-if="level !== 'passphrase'" type="primary" :loading="busy" @click="openEnable">
        {{ t('vault.enablePassphrase') }}
      </Button>
      <Button v-else danger :loading="busy" @click="openDisable">
        {{ t('vault.disablePassphrase') }}
      </Button>
    </SC_SecurityActions>
  </SC_SecurityCard>

  <!-- Резервная копия (VP-8): статус проверки + повторная проверка по желанию. -->
  <SC_SecurityCard>
    <SC_SecurityLevel>{{ t('vault.backupTitle') }}</SC_SecurityLevel>
    <SC_SecurityDesc :class="{ warn: backupStatus.state !== 'ok' }">{{
      backupStatusLabel
    }}</SC_SecurityDesc>
    <SC_SecurityActions>
      <Button @click="openBackupCheck('standalone')">{{ t('vault.backupCheckButton') }}</Button>
    </SC_SecurityActions>
  </SC_SecurityCard>

  <!-- Шаг 1 включения passphrase и самостоятельная проверка: челлендж по словам. -->
  <BackupCheckModal
    :open="backupCheckOpen"
    @verified="onBackupVerified"
    @cancel="backupCheckOpen = false"
  />

  <!-- Шаг 2 включения passphrase: пароль + повтор (только после проверенного бэкапа). -->
  <Modal
    :open="enableOpen"
    :title="t('vault.enablePassphrase')"
    :confirm-loading="busy"
    :ok-text="t('vault.save')"
    :cancel-text="t('vault.cancel')"
    :ok-button-props="{ disabled: !canEnable }"
    @ok="onEnable"
    @cancel="enableOpen = false"
  >
    <SC_SecurityForm>
      <SC_SecurityWarning>{{ t('vault.enableWarning') }}</SC_SecurityWarning>
      <Input v-model:value="pw1" type="password" :placeholder="t('vault.setPassphrase')" />
      <Input
        v-model:value="pw2"
        type="password"
        :placeholder="t('vault.confirmPassphrase')"
        @press-enter="onEnable"
      />
      <SC_SecurityFieldError v-if="enableError">{{ enableError }}</SC_SecurityFieldError>
    </SC_SecurityForm>
  </Modal>

  <!-- Выключение passphrase: подтверждение текущим паролем. -->
  <Modal
    :open="disableOpen"
    :title="t('vault.disablePassphrase')"
    :confirm-loading="busy"
    :ok-text="t('vault.save')"
    :cancel-text="t('vault.cancel')"
    :ok-button-props="{ disabled: !pwCurrent }"
    @ok="onDisable"
    @cancel="disableOpen = false"
  >
    <SC_SecurityForm>
      <Input
        v-model:value="pwCurrent"
        type="password"
        :placeholder="t('vault.currentPassphrase')"
        @press-enter="onDisable"
      />
    </SC_SecurityForm>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Input from '@/components/input'
import Button from '@/components/button'
import BackupCheckModal from './backup-check-modal.vue'
import {
  SC_SecurityActions,
  SC_SecurityCard,
  SC_SecurityLevel,
  SC_SecurityDesc,
  SC_SecurityForm,
  SC_SecurityWarning,
  SC_SecurityFieldError,
} from './security-section.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useSecuritySection } from '@/features/settings/use-security-section'
const {
  t,
  level,
  degraded,
  busy,
  levelLabel,
  levelDesc,
  backupStatus,
  backupStatusLabel,
  backupCheckOpen,
  openBackupCheck,
  onBackupVerified,
  enableOpen,
  pw1,
  pw2,
  enableError,
  canEnable,
  openEnable,
  onEnable,
  disableOpen,
  pwCurrent,
  openDisable,
  onDisable,
} = useSecuritySection()
</script>
