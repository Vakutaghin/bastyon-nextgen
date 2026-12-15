<template>
  <!-- Подтверждение кодом замка перед опасным: показать фразу, сменить или снять код. -->
  <Modal
    :open="appLock.confirmOpen"
    :width="380"
    :centered="true"
    :footer="null"
    :title="t('appLock.confirmTitle')"
    :destroy-on-close="true"
    @cancel="appLock.finishConfirm(false)"
  >
    <SC_ConfirmBody>
      <SC_LockHint :class="{ error: !!entry.hint.value }" aria-live="polite">
        {{ entry.hint.value || title }}
      </SC_LockHint>
      <PinPad
        v-if="appLock.kind === 'pin'"
        ref="inputRef"
        :length="appLock.digits"
        :disabled="entry.paused.value"
        keyboard
        compact
        @complete="onCode"
      />
      <PatternGrid
        v-else-if="appLock.kind === 'pattern'"
        ref="inputRef"
        :disabled="entry.paused.value"
        compact
        @complete="(dots) => onCode(patternToCode(dots))"
      />
    </SC_ConfirmBody>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import PinPad from './pin-pad.vue'
import PatternGrid from './pattern-grid.vue'
import { SC_ConfirmBody, SC_LockHint } from './styled'
import { useAppLockConfirmModal } from '@/features/settings/lock/use-app-lock-confirm-modal'
const { t, appLock, title, entry, onCode, patternToCode } = useAppLockConfirmModal()
</script>
