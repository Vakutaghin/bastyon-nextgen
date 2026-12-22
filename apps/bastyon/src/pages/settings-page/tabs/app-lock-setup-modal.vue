<template>
  <!-- Новый код замка: вид и длина → придумать → повторить. -->
  <Modal
    :open="open"
    :width="400"
    :centered="true"
    :footer="null"
    :title="kind === 'pattern' ? t('appLock.setPattern') : t('appLock.setPin')"
    :destroy-on-close="true"
    @cancel="emit('cancel')"
  >
    <SC_SetupBody>
      <template v-if="step === 'create'">
        <Segmented v-model:value="kind" :options="kindOptions" block />
        <Segmented
          v-if="kind === 'pin'"
          v-model:value="digits"
          :options="digitOptions"
          :aria-label="t('appLock.kindPin')"
        />
      </template>
      <SC_LockHint :class="{ error: !!error }" aria-live="polite">{{
        error || prompt
      }}</SC_LockHint>
      <PinPad
        v-if="kind === 'pin'"
        ref="inputRef"
        :length="digits"
        :disabled="saving"
        keyboard
        compact
        @complete="accept"
      />
      <PatternGrid v-else ref="inputRef" :disabled="saving" compact @complete="onPattern" />
      <SC_SecurityDesc>{{ t('appLock.forgetHint') }}</SC_SecurityDesc>
    </SC_SetupBody>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Segmented from '@/components/segmented'
import PinPad from '@/components/app-lock/pin-pad.vue'
import PatternGrid from '@/components/app-lock/pattern-grid.vue'
import { SC_LockHint } from '@/components/app-lock/styled'
import { SC_SecurityDesc } from './security-section.styled'
import { SC_SetupBody } from './app-lock-section.styled'
const props = defineProps<{ open: boolean; initialKind: LockKind }>()
const emit = defineEmits<{ done: []; cancel: [] }>()
import type { LockKind } from '@/helpers/app-lock/app-lock-config'
import { useAppLockSetupModal } from '@/features/settings/use-app-lock-setup-modal'
const {
  t,
  kind,
  digits,
  step,
  error,
  saving,
  kindOptions,
  digitOptions,
  prompt,
  accept,
  onPattern,
} = useAppLockSetupModal(props, emit)
</script>
