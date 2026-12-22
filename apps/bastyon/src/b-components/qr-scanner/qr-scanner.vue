<template>
  <SC_QrScanner>
    <SC_QrActions>
      <SC_QrUploadLabel>
        <PictureOutlined />
        {{ t('auth.qrUpload') }}
        <SC_QrHiddenInput type="file" accept="image/*" @change="handleFileChange" />
      </SC_QrUploadLabel>

      <Button v-if="!cameraActive" type="default" :disabled="busy" @click="startCamera">
        <template #icon><CameraOutlined /></template>
        {{ t('auth.qrUseCamera') }}
      </Button>
      <Button v-else type="default" danger @click="stopCamera">
        {{ t('auth.qrStopCamera') }}
      </Button>
    </SC_QrActions>

    <SC_QrVideoWrap v-show="cameraActive">
      <SC_QrVideo ref="videoRef" playsinline muted />
      <SC_QrFrame />
    </SC_QrVideoWrap>

    <SC_QrHint v-if="cameraActive">{{ t('auth.qrScanning') }}</SC_QrHint>
    <SC_QrHint v-else>{{ t('auth.qrHint') }}</SC_QrHint>

    <SC_QrError v-if="errorMessage">{{ errorMessage }}</SC_QrError>
    <!-- Отказ насовсем: системный диалог Android больше не появится. -->
    <Button v-if="cameraDenied" size="small" @click="openAppSettings">
      {{ t('auth.qrOpenSettings') }}
    </Button>
  </SC_QrScanner>
</template>

<script setup lang="ts">
import { CameraOutlined, PictureOutlined } from '@/components/icons'
import Button from '@/components/button/button.vue'
import {
  SC_QrScanner,
  SC_QrActions,
  SC_QrUploadLabel,
  SC_QrHiddenInput,
  SC_QrVideoWrap,
  SC_QrVideo,
  SC_QrFrame,
  SC_QrHint,
  SC_QrError,
} from './qr-scanner.styled'

const emit = defineEmits<{
  /** Успешно декодированный текст QR-кода (мнемоника / приватный ключ / payload). */
  decoded: [text: string]
}>()
import { useQrScanner } from '@/features/mesh/use-qr-scanner'
const {
  openAppSettings,
  t,
  cameraActive,
  busy,
  errorMessage,
  cameraDenied,
  handleFileChange,
  startCamera,
  stopCamera,
} = useQrScanner(emit)
defineExpose({ stopCamera })
</script>
