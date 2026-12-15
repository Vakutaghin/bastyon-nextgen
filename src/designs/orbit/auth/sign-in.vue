<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Eye, EyeOff, QrCode } from '@lucide/vue'
import { useSignInModal } from '@/features/auth/use-sign-in'
import type { SignInModalEmits } from '@/features/auth/sign-in-types'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import QrScanner from '../mesh/qr-scanner.vue'
import { SC_Auth } from './styled'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<SignInModalEmits>()
const { t } = useI18n()
const {
  privateKey,
  loading,
  error,
  showPassword,
  showQrScanner,
  isCancelling,
  handleSignIn,
  handleCancel,
  handleOpenRegister,
  toggleQrScanner,
  handleQrDecoded,
} = useSignInModal(props, emit)
</script>
<template>
  <OrbitDialog
    placement="form"
    :open="open"
    :title="t('auth.signInTitle')"
    :persistent="loading"
    @update:open="handleCancel"
  >
    <SC_Auth>
      <OrbitField
        v-model="privateKey"
        :label="t('auth.mnemonicOrKeyLabel')"
        :type="showPassword ? 'text' : 'password'"
        :placeholder="t('auth.mnemonicOrKeyPlaceholder')"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        :disabled="loading"
        :error="error || undefined"
        @keyup.enter="handleSignIn"
      >
        <template #suffix
          ><OrbitButton
            variant="ghost"
            :disabled="loading"
            :icon-label="t(showPassword ? 'auth.hide' : 'auth.show')"
            @click="showPassword = !showPassword"
            ><EyeOff v-if="showPassword" :size="18" /><Eye v-else :size="18" /></OrbitButton
        ></template>
      </OrbitField>
      <p class="hint">
        <strong>{{ t('auth.mnemonicLabel') }}</strong> {{ t('auth.mnemonicHint') }}<br /><strong>{{
          t('auth.privateKeyLabel')
        }}</strong>
        {{ t('auth.privateKeyHint') }}
      </p>
      <OrbitButton variant="soft" :disabled="loading" @click="toggleQrScanner"
        ><QrCode :size="18" />{{ t(showQrScanner ? 'auth.qrHide' : 'auth.scanQr') }}</OrbitButton
      >
      <QrScanner v-if="showQrScanner" @decoded="handleQrDecoded" />
      <div class="row">
        <small>{{ t('auth.notRegisteredYet') }}</small
        ><OrbitButton variant="ghost" :disabled="loading" @click="handleOpenRegister">{{
          t('auth.register')
        }}</OrbitButton>
      </div>
    </SC_Auth>
    <template #actions>
      <OrbitButton variant="soft" :disabled="isCancelling" @click="handleCancel">{{
        t(isCancelling ? 'auth.cancelling' : 'auth.cancel')
      }}</OrbitButton>
      <OrbitButton :busy="loading" :disabled="!privateKey.trim()" @click="handleSignIn">{{
        t('auth.signIn')
      }}</OrbitButton>
    </template></OrbitDialog
  >
</template>
