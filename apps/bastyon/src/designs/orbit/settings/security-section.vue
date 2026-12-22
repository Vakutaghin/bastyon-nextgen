<script setup lang="ts">
import { useSecuritySection } from '@/features/settings/use-security-section'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Form } from './styled'
import BackupCheck from './backup-check.vue'
import TopicLink from '../help/topic-link.vue'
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
<template>
  <section class="card">
    <h3>{{ t('vault.security') }} - {{ levelLabel }} <TopicLink topic="device-protection" /></h3>
    <p>{{ levelDesc }}</p>
    <template v-if="!degraded">
      <OrbitButton v-if="level !== 'passphrase'" :busy="busy" @click="openEnable">{{
        t('vault.enablePassphrase')
      }}</OrbitButton>
      <OrbitButton v-else variant="danger" :busy="busy" @click="openDisable">{{
        t('vault.disablePassphrase')
      }}</OrbitButton>
    </template>
  </section>
  <section class="card">
    <h3>{{ t('vault.backupTitle') }}</h3>
    <p :class="{ warning: backupStatus.state !== 'ok' }">{{ backupStatusLabel }}</p>
    <OrbitButton variant="soft" @click="openBackupCheck('standalone')">{{
      t('vault.backupCheckButton')
    }}</OrbitButton>
  </section>
  <BackupCheck
    v-if="backupCheckOpen"
    open
    @verified="onBackupVerified"
    @cancel="backupCheckOpen = false"
  />
  <OrbitDialog
    placement="form"
    v-if="enableOpen || disableOpen"
    :open="true"
    :persistent="busy"
    :title="t(enableOpen ? 'vault.enablePassphrase' : 'vault.disablePassphrase')"
    @update:open="enableOpen = disableOpen = false"
  >
    <SC_Form>
      <template v-if="enableOpen">
        <p class="warning">{{ t('vault.enableWarning') }}</p>
        <label
          >{{ t('vault.setPassphrase')
          }}<input type="password" autocomplete="new-password" v-model="pw1"
        /></label>
        <label
          >{{ t('vault.confirmPassphrase')
          }}<input
            type="password"
            autocomplete="new-password"
            v-model="pw2"
            @keydown.enter.prevent="onEnable"
        /></label>
        <p v-if="enableError" role="alert">{{ enableError }}</p>
      </template>
      <label v-else
        >{{ t('vault.currentPassphrase')
        }}<input
          type="password"
          autocomplete="current-password"
          v-model="pwCurrent"
          @keydown.enter.prevent="onDisable"
      /></label>
    </SC_Form>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="busy" @click="enableOpen = disableOpen = false">{{
        t('vault.cancel')
      }}</OrbitButton>
      <OrbitButton
        :busy="busy"
        :disabled="enableOpen ? !canEnable : !pwCurrent"
        @click="enableOpen ? onEnable() : onDisable()"
        >{{ t('vault.save') }}</OrbitButton
      >
    </template>
  </OrbitDialog>
</template>
