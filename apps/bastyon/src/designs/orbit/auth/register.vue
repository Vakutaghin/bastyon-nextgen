<script setup lang="ts">
import { useRegister, type ValidationPayload } from '@/features/auth/use-register'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import { SC_Auth } from './styled'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{
  'update:open': [value: boolean]
  validation: [payload: ValidationPayload]
  cancel: []
  openSignIn: []
}>()
const {
  t,
  nickname,
  email,
  loading,
  error,
  nameTaken,
  isCancelling,
  isFormValid,
  onNicknameInput,
  onEmailInput,
  handleOpenSignIn,
  handleCancel,
  handleRegister,
} = useRegister(props, emit)
</script>
<template>
  <OrbitDialog
    placement="form"
    :open="open"
    :title="t('auth.registerTitle')"
    :persistent="loading"
    @update:open="handleCancel"
  >
    <SC_Auth>
      <OrbitField
        :model-value="nickname"
        :label="t('auth.nickname')"
        :placeholder="t('auth.nicknamePlaceholder')"
        :disabled="loading"
        maxlength="20"
        :hint="t('auth.nicknameHint')"
        :error="nameTaken ? t('auth.errorNameTaken') : undefined"
        @update:model-value="onNicknameInput"
        @keyup.enter="handleRegister"
      />
      <OrbitField
        :model-value="email"
        type="email"
        :label="t('auth.email') + ' ' + t('auth.optional')"
        :placeholder="t('auth.emailPlaceholder')"
        :disabled="loading"
        @input="onEmailInput"
        @keyup.enter="handleRegister"
      />
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="row">
        <small>{{ t('auth.alreadyRegistered') }}</small
        ><OrbitButton variant="ghost" :disabled="loading" @click="handleOpenSignIn">{{
          t('auth.signIn')
        }}</OrbitButton>
      </div>
    </SC_Auth>
    <template #actions>
      <OrbitButton variant="soft" :disabled="isCancelling" @click="handleCancel">{{
        t(isCancelling ? 'auth.cancelling' : 'auth.cancel')
      }}</OrbitButton>
      <OrbitButton :busy="loading" :disabled="!isFormValid" @click="handleRegister">{{
        t('auth.register')
      }}</OrbitButton>
    </template></OrbitDialog
  >
</template>
