<template>
  <!-- Вход в приложение: пин-код или графический ключ (stores/app-lock-store). -->
  <SC_SecurityCard>
    <SC_SecurityLevel
      >{{ t('appLock.sectionTitle') }} <HelpLink topic="device-protection"
    /></SC_SecurityLevel>

    <template v-if="!appLock.enabled">
      <SC_SecurityDesc>
        {{ available ? t('appLock.descOff') : t('appLock.descUnavailable') }}
      </SC_SecurityDesc>
      <SC_AppLockActions v-if="available">
        <Button type="primary" @click="openSetup('pin')">{{ t('appLock.setPin') }}</Button>
        <Button @click="openSetup('pattern')">{{ t('appLock.setPattern') }}</Button>
      </SC_AppLockActions>
    </template>

    <template v-else>
      <SC_SecurityDesc>
        {{
          appLock.kind === 'pattern'
            ? t('appLock.descPattern')
            : t('appLock.descPin', { n: appLock.digits })
        }}
        <template v-if="passphrase">{{ t('appLock.descPassphrase') }}</template>
      </SC_SecurityDesc>
      <SC_AppLockRow>
        {{ t('appLock.autoLockLabel') }}
        <Select
          :value="appLock.autoLockAfter"
          :options="autoLockOptions"
          size="middle"
          :aria-label="t('appLock.autoLockLabel')"
          @change="onAutoLock"
        />
        <SC_AppLockHint>{{ t('appLock.autoLockHint') }}</SC_AppLockHint>
      </SC_AppLockRow>
      <SC_AppLockActions>
        <Button @click="appLock.lock()">{{ t('appLock.lockNow') }}</Button>
        <Button @click="onChange">{{ t('appLock.change') }}</Button>
        <Button danger @click="onDisable">{{ t('appLock.disable') }}</Button>
      </SC_AppLockActions>
    </template>
  </SC_SecurityCard>

  <AppLockSetupModal
    :open="setupOpen"
    :initial-kind="setupKind"
    @done="setupOpen = false"
    @cancel="setupOpen = false"
  />
</template>

<script setup lang="ts">
import Button from '@/components/button'
import Select from '@/components/select'
import AppLockSetupModal from './app-lock-setup-modal.vue'
import { SC_SecurityCard, SC_SecurityDesc, SC_SecurityLevel } from './security-section.styled'
import { SC_AppLockActions, SC_AppLockHint, SC_AppLockRow } from './app-lock-section.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useAppLockSection } from '@/features/settings/use-app-lock-section'
const {
  t,
  appLock,
  available,
  passphrase,
  autoLockOptions,
  onAutoLock,
  setupOpen,
  setupKind,
  openSetup,
  onChange,
  onDisable,
} = useAppLockSection()
</script>
