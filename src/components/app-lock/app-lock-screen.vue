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
      <SC_LockBody v-if="view === 'code'">
        <SC_LockLogo :src="logoSrc" alt="" />
        <SC_LockTitle>{{ title }}</SC_LockTitle>
        <SC_LockHint :class="{ error: !!entry.hint.value }" aria-live="polite">
          {{ entry.hint.value }}
        </SC_LockHint>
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
        <SC_LockLink type="button" @click="openRecover">
          {{ appLock.kind === 'pattern' ? t('appLock.forgotPattern') : t('appLock.forgotPin') }}
        </SC_LockLink>
      </SC_LockBody>

      <!-- Код забыт: фраза или ключ любого аккаунта с устройства снимают замок. -->
      <SC_LockBody v-else-if="view === 'recover'" class="form">
        <SC_LockTitle>{{ t('appLock.recoverTitle') }}</SC_LockTitle>
        <SC_LockText>{{ t('appLock.recoverText') }}</SC_LockText>
        <TextArea
          ref="secretRef"
          v-model:value="secret"
          :auto-size="{ minRows: 3, maxRows: 5 }"
          :placeholder="t('appLock.recoverPlaceholder')"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
        />
        <SC_LockHint v-if="recoverError" class="error">{{ recoverError }}</SC_LockHint>
        <Button
          type="primary"
          block
          :loading="recovering"
          :disabled="!secret.trim()"
          @click="onRecover"
        >
          {{ t('appLock.recoverSubmit') }}
        </Button>
        <SC_LockLink type="button" @click="view = 'code'">{{ t('appLock.back') }}</SC_LockLink>
        <SC_LockLink type="button" class="danger" @click="view = 'signout'">
          {{ t('appLock.noBackup') }}
        </SC_LockLink>
      </SC_LockBody>

      <!-- Записи нет: остаётся выйти из всех аккаунтов на устройстве. -->
      <SC_LockBody v-else class="form">
        <SC_LockTitle>{{ t('appLock.signOutTitle') }}</SC_LockTitle>
        <SC_LockText>{{ t('appLock.signOutText') }}</SC_LockText>
        <Button danger block :loading="signingOut" @click="onSignOut">
          {{ t('appLock.signOutConfirm') }}
        </Button>
        <SC_LockLink type="button" @click="view = 'recover'">{{ t('appLock.back') }}</SC_LockLink>
      </SC_LockBody>
    </SC_LockScreen>
  </Teleport>
</template>

<script setup lang="ts">
import TextArea from '@/components/textarea'
import Button from '@/components/button'
import { useTheme } from '@/composables/use-theme'
import { logoData } from '@/b-components/header/dummy-data/logo-data'
import PinPad from './pin-pad.vue'
import PatternGrid from './pattern-grid.vue'
import {
  SC_LockBody,
  SC_LockHint,
  SC_LockLink,
  SC_LockLogo,
  SC_LockScreen,
  SC_LockText,
  SC_LockTitle,
} from './styled'
import { computed } from 'vue'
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
const { isDark } = useTheme()
const logoSrc = computed(() => (isDark.value ? logoData.logoWhite : logoData.logoBlack))
</script>
