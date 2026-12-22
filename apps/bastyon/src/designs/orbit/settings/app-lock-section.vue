<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'

import AppLockSetupModal from './app-lock-setup-modal.vue'
import HelpLink from '../help/topic-link.vue'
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

<template>
  <section class="card">
    <h3>{{ t('appLock.sectionTitle') }} <HelpLink topic="device-protection" /></h3>

    <template v-if="!appLock.enabled">
      <p>
        {{ available ? t('appLock.descOff') : t('appLock.descUnavailable') }}
      </p>
      <div class="options" v-if="available">
        <OrbitButton variant="primary" @click="openSetup('pin')">{{
          t('appLock.setPin')
        }}</OrbitButton>
        <OrbitButton @click="openSetup('pattern')">{{ t('appLock.setPattern') }}</OrbitButton>
      </div>
    </template>

    <template v-else>
      <p>
        {{
          appLock.kind === 'pattern'
            ? t('appLock.descPattern')
            : t('appLock.descPin', { n: appLock.digits })
        }}
        <template v-if="passphrase">{{ t('appLock.descPassphrase') }}</template>
      </p>
      <div class="options">
        {{ t('appLock.autoLockLabel') }}
        <select
          :value="appLock.autoLockAfter"
          :aria-label="t('appLock.autoLockLabel')"
          @change="onAutoLock(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="opt in autoLockOptions" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </option>
        </select>
        <small>{{ t('appLock.autoLockHint') }}</small>
      </div>
      <div class="options">
        <OrbitButton @click="appLock.lock()">{{ t('appLock.lockNow') }}</OrbitButton>
        <OrbitButton @click="onChange">{{ t('appLock.change') }}</OrbitButton>
        <OrbitButton variant="danger" @click="onDisable">{{ t('appLock.disable') }}</OrbitButton>
      </div>
    </template>
  </section>

  <AppLockSetupModal
    v-if="setupOpen"
    :open="setupOpen"
    :initial-kind="setupKind"
    @done="setupOpen = false"
    @cancel="setupOpen = false"
  />
</template>
