<script setup lang="ts">
import { useAppLockSetupModal } from '@/features/settings/use-app-lock-setup-modal'
import type { LockKind } from '@/helpers/app-lock/app-lock-config'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Form } from './styled'
import PinPad from './pin-pad.vue'
import PatternGrid from './pattern-grid.vue'
const props = defineProps<{ open: boolean; initialKind: LockKind }>()
const emit = defineEmits<{ done: []; cancel: [] }>()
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
<template>
  <OrbitDialog
    placement="form"
    :open="open"
    :persistent="saving"
    :title="kind === 'pattern' ? t('appLock.setPattern') : t('appLock.setPin')"
    @update:open="emit('cancel')"
  >
    <SC_Form>
      <template v-if="step === 'create'">
        <div>
          <OrbitButton
            v-for="opt in kindOptions"
            :key="opt.value"
            :aria-pressed="kind === opt.value"
            :variant="kind === opt.value ? 'primary' : 'soft'"
            @click="kind = opt.value"
            >{{ opt.label }}</OrbitButton
          >
        </div>
        <div v-if="kind === 'pin'">
          <OrbitButton
            v-for="opt in digitOptions"
            :key="opt.value"
            :aria-pressed="digits === opt.value"
            :variant="digits === opt.value ? 'primary' : 'soft'"
            @click="digits = opt.value"
            >{{ opt.label }}</OrbitButton
          >
        </div>
      </template>
      <p aria-live="polite" :class="{ warning: error }">{{ error || prompt }}</p>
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
      <small>{{ t('appLock.forgetHint') }}</small>
    </SC_Form>
  </OrbitDialog>
</template>
