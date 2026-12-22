<script setup lang="ts">
import { ref } from 'vue'
import type { CaptchaData } from '@/blockchain/api/captcha-api'
import { useI18n } from 'vue-i18n'
import { useCaptcha, type CaptchaProps, type CaptchaEmits } from '@/features/auth/use-captcha'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import { SC_Auth } from './styled'
const props = defineProps<CaptchaProps & { open: boolean }>()
const emit = defineEmits<CaptchaEmits & { (event: 'cancel'): void }>()
const { t } = useI18n()
const error = ref('')
const {
  captchaImgSrc,
  inputText,
  reasonText,
  isValid,
  handleFocus,
  handleSubmit,
  handleRedo,
  busy,
} = useCaptcha(props, (event, payload?: string | CaptchaData) => {
  if (event === 'error') error.value = String(payload)
  else if (event === 'redo') {
    error.value = ''
    emit('redo')
  } else if (event === 'success' && typeof payload === 'object') emit('success', payload)
})
</script>
<template>
  <OrbitDialog
    placement="form"
    :open="open"
    :title="reasonText || t('accountMsg.captchaTitle')"
    @update:open="emit('cancel')"
  >
    <SC_Auth>
      <img
        v-if="captchaImgSrc"
        class="challenge"
        :src="captchaImgSrc"
        :alt="t('misc.enterTextFromImage')"
      />
      <OrbitField
        v-model="inputText"
        :label="t('misc.enterTextFromImage')"
        :placeholder="t('misc.enterText')"
        autocomplete="off"
        :error="error"
        :disabled="busy"
        @focus="handleFocus"
        @keyup.enter="handleSubmit"
      />
    </SC_Auth>
    <template #actions>
      <OrbitButton variant="soft" :disabled="busy" @click="handleRedo">{{
        t('misc.refresh')
      }}</OrbitButton>
      <OrbitButton :busy="busy" :disabled="!isValid" @click="handleSubmit">{{
        t('misc.next')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
