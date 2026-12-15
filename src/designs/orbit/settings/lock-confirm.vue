<script setup lang="ts">
import { useAppLockConfirmModal } from '@/features/settings/lock/use-app-lock-confirm-modal'
import PinPad from './pin-pad.vue'
import PatternGrid from './pattern-grid.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Form } from './styled'
const { t, appLock, title, entry, onCode, patternToCode } = useAppLockConfirmModal()
</script>
<template>
  <OrbitDialog
    placement="form"
    :open="appLock.confirmOpen"
    :title="t('appLock.confirmTitle')"
    @update:open="appLock.finishConfirm(false)"
  >
    <SC_Form
      ><p aria-live="polite">{{ entry.hint.value || title }}</p>
      <PinPad
        v-if="appLock.kind === 'pin'"
        ref="inputRef"
        :length="appLock.digits"
        :disabled="entry.paused.value || entry.busy.value"
        keyboard
        compact
        @complete="onCode"
      />
      <PatternGrid
        v-else-if="appLock.kind === 'pattern'"
        ref="inputRef"
        :disabled="entry.paused.value || entry.busy.value"
        compact
        @complete="(dots) => onCode(patternToCode(dots))"
      />
    </SC_Form>
  </OrbitDialog>
</template>
