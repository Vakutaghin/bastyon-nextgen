<script setup lang="ts">
import { ShieldCheck } from '@lucide/vue'
import PinPad from './pin-pad.vue'
import PatternGrid from './pattern-grid.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_LockScreen } from './lock.styled'
import { useLockScreen } from '@/features/settings/lock/use-lock-screen'
const {
  t,
  appLock,
  view,
  title,
  entry,
  onCode,
  secret,
  recovering,
  recoverError,
  openRecover,
  onRecover,
  signingOut,
  onSignOut,
  patternToCode,
} = useLockScreen()
</script>
<template>
  <Teleport to="body">
    <SC_LockScreen
      v-if="appLock.locked"
      ref="rootRef"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      tabindex="-1"
    >
      <div v-if="view === 'code'">
        <ShieldCheck :size="42" />
        <h2>{{ title }}</h2>
        <p :class="{ error: !!entry.hint.value }" aria-live="polite">
          {{ entry.hint.value }}
        </p>
        <PinPad
          v-if="appLock.kind === 'pin'"
          ref="inputRef"
          :length="appLock.digits"
          :disabled="entry.paused.value"
          keyboard
          @complete="onCode"
        />
        <PatternGrid
          v-else
          ref="inputRef"
          :disabled="entry.paused.value"
          @complete="(dots) => onCode(patternToCode(dots))"
        />
        <button type="button" @click="openRecover">
          {{ appLock.kind === 'pattern' ? t('appLock.forgotPattern') : t('appLock.forgotPin') }}
        </button>
      </div>

      <!-- Код забыт: фраза или ключ любого аккаунта с устройства снимают замок. -->
      <div v-else-if="view === 'recover'" class="form">
        <h2>{{ t('appLock.recoverTitle') }}</h2>
        <p>{{ t('appLock.recoverText') }}</p>
        <textarea
          ref="secretRef"
          v-model="secret"
          rows="4"
          :placeholder="t('appLock.recoverPlaceholder')"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
        />
        <p v-if="recoverError" class="error">{{ recoverError }}</p>
        <OrbitButton
          variant="primary"
          :busy="recovering"
          :disabled="!secret.trim()"
          @click="onRecover"
        >
          {{ t('appLock.recoverSubmit') }}
        </OrbitButton>
        <button type="button" @click="view = 'code'">{{ t('appLock.back') }}</button>
        <button type="button" class="danger" @click="view = 'signout'">
          {{ t('appLock.noBackup') }}
        </button>
      </div>

      <!-- Записи нет: остаётся выйти из всех аккаунтов на устройстве. -->
      <div v-else class="form">
        <h2>{{ t('appLock.signOutTitle') }}</h2>
        <p>{{ t('appLock.signOutText') }}</p>
        <OrbitButton variant="danger" :busy="signingOut" @click="onSignOut">
          {{ t('appLock.signOutConfirm') }}
        </OrbitButton>
        <button type="button" @click="view = 'recover'">{{ t('appLock.back') }}</button>
      </div>
    </SC_LockScreen>
  </Teleport>
</template>
