<script setup lang="ts">
import { Copy } from '@lucide/vue'
import { useMnemonic } from '@/features/auth/use-mnemonic'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Auth } from './styled'
const props = defineProps<{ open: boolean; mnemonic: string; privateKeyHex: string }>()
const emit = defineEmits<{ 'update:open': [value: boolean]; close: [] }>()
const {
  t,
  formattedMnemonic,
  displayPrivateKeyHex,
  hasMnemonic,
  hasPrivateKey,
  copyMnemonic,
  copyPrivateKey,
  handleClose,
} = useMnemonic(props, emit)
</script>
<template>
  <OrbitDialog placement="form" :open="open" :title="t('auth.saveSeedTitle')" persistent>
    <SC_Auth>
      <p role="alert">
        <strong>{{ t('auth.important') }}</strong> {{ t('auth.saveSeedWarning') }}
        <strong>{{ t('auth.neverShare') }}</strong>
      </p>
      <small v-if="hasMnemonic && hasPrivateKey">{{ t('auth.equivalenceNote') }}</small>
      <div v-if="hasMnemonic">
        <div class="row">
          <strong>{{ t('auth.seedPhrase') }}</strong
          ><OrbitButton variant="ghost" :icon-label="t('auth.copySeed')" @click="copyMnemonic"
            ><Copy :size="19"
          /></OrbitButton>
        </div>
        <code>{{ formattedMnemonic }}</code>
      </div>
      <div v-if="hasPrivateKey">
        <div class="row">
          <strong>{{ t('auth.privateKeyHex') }}</strong
          ><OrbitButton variant="ghost" :icon-label="t('auth.copyKey')" @click="copyPrivateKey"
            ><Copy :size="19"
          /></OrbitButton>
        </div>
        <code>{{ displayPrivateKeyHex }}</code>
      </div>
    </SC_Auth>
    <template #actions
      ><OrbitButton @click="handleClose">{{ t('auth.gotIt') }}</OrbitButton></template
    >
  </OrbitDialog>
</template>
