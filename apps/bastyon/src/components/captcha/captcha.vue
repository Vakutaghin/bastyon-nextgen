<template>
  <SC_CaptchaWrapper>
    <SC_Reason v-if="reasonText">
      <span>{{ reasonText }}</span>
    </SC_Reason>

    <SC_Subcaption>
      <span>{{ t('misc.enterTextFromImage') }}</span>
    </SC_Subcaption>

    <SC_CaptchaImageWrapper :shown="imageShown">
      <SC_CaptchaImage>
        <!-- SVG капчи приходит с ноды (недоверенный источник). Рендерим через
             data-URI <img>, а не v-html: SVG внутри <img> исполняется в
             sandbox-режиме (без скриптов/внешних запросов) — закрывает P1-4. -->
        <SC_CaptchaSvgImage v-if="captchaImgSrc">
          <img :src="captchaImgSrc" :alt="t('misc.enterTextFromImage')" />
        </SC_CaptchaSvgImage>
      </SC_CaptchaImage>
    </SC_CaptchaImageWrapper>

    <SC_Controls :shown="controlsShown">
      <SC_InputWrapper>
        <SC_CaptchaInput
          v-model="inputText"
          type="text"
          :placeholder="t('misc.enterText')"
          @keyup="handleInput"
          @focus="handleFocus"
        />
      </SC_InputWrapper>

      <SC_ButtonsContainer>
        <SC_SubmitButton :disabled="busy || !isValid" @click="handleSubmit">
          {{ t('misc.next') }}
        </SC_SubmitButton>
        <SC_RedoButton :disabled="busy" @click="handleRedo">
          {{ t('misc.refresh') }}
        </SC_RedoButton>
      </SC_ButtonsContainer>
    </SC_Controls>
  </SC_CaptchaWrapper>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { CaptchaData } from '@/blockchain/api/captcha-api'
import { useCaptcha } from '@/features/auth/use-captcha'
import {
  SC_CaptchaWrapper,
  SC_Reason,
  SC_Subcaption,
  SC_CaptchaImageWrapper,
  SC_CaptchaImage,
  SC_CaptchaSvgImage,
  SC_Controls,
  SC_InputWrapper,
  SC_CaptchaInput,
  SC_ButtonsContainer,
  SC_SubmitButton,
  SC_RedoButton,
} from './styled'

const p = defineProps<{
  captcha: CaptchaData | null
  reason?: string
  proxyOptions?: { proxy?: string }
}>()

const emit = defineEmits<{
  (e: 'success', captcha: CaptchaData): void
  (e: 'error', error: string): void
  (e: 'redo'): void
}>()

const { t } = useI18n()

const {
  busy,
  captchaImgSrc,
  inputText,
  imageShown,
  controlsShown,
  reasonText,
  isValid,
  handleInput,
  handleFocus,
  handleSubmit,
  handleRedo,
} = useCaptcha(p, emit)
</script>
