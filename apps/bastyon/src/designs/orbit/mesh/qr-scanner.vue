<script setup lang="ts">
import { useQrScanner } from '@/features/mesh/use-qr-scanner'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_MeshRow } from './mesh-page.styled'
const emit = defineEmits<{ decoded: [text: string] }>()
const {
  openAppSettings,
  t,
  fileInputRef,
  cameraActive,
  busy,
  errorMessage,
  cameraDenied,
  handleFileChange,
  startCamera,
  stopCamera,
} = useQrScanner(emit)
</script>
<template>
  <SC_MeshRow>
    <input ref="fileInputRef" hidden type="file" accept="image/*" @change="handleFileChange" />
    <OrbitButton variant="soft" :disabled="busy" @click="fileInputRef?.click()">{{
      t('auth.qrUpload')
    }}</OrbitButton>
    <OrbitButton v-if="cameraActive" variant="danger" @click="stopCamera">{{
      t('auth.qrStopCamera')
    }}</OrbitButton>
    <OrbitButton v-else :busy="busy" @click="startCamera">{{ t('auth.qrUseCamera') }}</OrbitButton>
    <video v-show="cameraActive" ref="videoRef" playsinline muted />
    <small>{{ t(cameraActive ? 'auth.qrScanning' : 'auth.qrHint') }}</small>
    <p role="alert" class="warning" v-if="errorMessage">{{ errorMessage }}</p>
    <OrbitButton v-if="cameraDenied" @click="openAppSettings">{{
      t('auth.qrOpenSettings')
    }}</OrbitButton>
  </SC_MeshRow>
</template>
