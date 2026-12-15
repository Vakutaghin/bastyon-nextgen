<template>
  <Modal
    v-model:open="isOpen"
    :title="t('auth.registerTitle')"
    :width="500"
    :centered="true"
    :closable="!loading"
    :mask-closable="!loading"
    :keyboard="!loading"
    :destroy-on-close="true"
    @cancel="handleCancel"
  >
    <SC_RegisterForm>
      <SC_FormItem>
        <SC_FormLabel for="register-nickname"> {{ t('auth.nickname') }} </SC_FormLabel>
        <SC_InputWrapper>
          <input
            id="register-nickname"
            :value="nickname"
            :placeholder="t('auth.nicknamePlaceholder')"
            :disabled="loading"
            maxlength="20"
            @input="onNicknameInput"
            @keyup.enter="handleRegister"
          />
        </SC_InputWrapper>
        <SC_FormHintError v-if="nameTaken" role="alert">
          {{ t('auth.errorNameTaken') }}
        </SC_FormHintError>
        <SC_FormHint v-else>
          {{ t('auth.nicknameHint') }}
        </SC_FormHint>
      </SC_FormItem>

      <SC_FormItem>
        <SC_FormLabel for="register-email">
          {{ t('auth.email') }}
          <SC_FormLabelOptional>{{ t('auth.optional') }}</SC_FormLabelOptional>
        </SC_FormLabel>
        <SC_InputWrapper>
          <input
            id="register-email"
            :value="email"
            type="email"
            :placeholder="t('auth.emailPlaceholder')"
            :disabled="loading"
            @input="onEmailInput"
            @keyup.enter="handleRegister"
          />
        </SC_InputWrapper>
      </SC_FormItem>

      <SC_ErrorMessage v-if="error">
        {{ error }}
      </SC_ErrorMessage>

      <SC_LinkToSignIn>
        {{ t('auth.alreadyRegistered') }}
        <SC_LinkButton :isDisabled="loading" @click="handleOpenSignIn">
          {{ t('auth.signIn') }}
        </SC_LinkButton>
      </SC_LinkToSignIn>
    </SC_RegisterForm>

    <template #footer>
      <SC_FooterActions>
        <!-- Во время регистрации «Отмена» остаётся активной — единственный явный
             способ прервать процесс (крестик/маска/Esc заблокированы). -->
        <Button type="default" :disabled="isCancelling" @click="handleCancel">
          {{ isCancelling ? t('auth.cancelling') : t('auth.cancel') }}
        </Button>
        <Button
          type="primary"
          :loading="loading"
          :disabled="!isFormValid || loading"
          @click="handleRegister"
        >
          {{ t('auth.register') }}
        </Button>
      </SC_FooterActions>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal/modal.vue'
import Button from '@/components/button/button.vue'
import {
  SC_RegisterForm,
  SC_FormItem,
  SC_FormLabel,
  SC_FormLabelOptional,
  SC_InputWrapper,
  SC_FormHint,
  SC_FormHintError,
  SC_ErrorMessage,
  SC_LinkToSignIn,
  SC_LinkButton,
  SC_FooterActions,
} from './styled'
import { useRegister, type ValidationPayload } from '@/features/auth/use-register'
const props = withDefaults(defineProps<{ open?: boolean }>(), { open: false })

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
  isOpen,
  isFormValid,
  onNicknameInput,
  onEmailInput,
  handleOpenSignIn,
  handleCancel,
  handleRegister,
} = useRegister(props, emit)
</script>
