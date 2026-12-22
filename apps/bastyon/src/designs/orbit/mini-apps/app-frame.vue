<script setup lang="ts">
import { watch } from 'vue'
import { ShieldCheck } from '@lucide/vue'
import { useMiniAppFrame } from '@/features/mini-apps/use-mini-app-frame'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitLoader from '../loader/orbit-loader.vue'
const props = defineProps<{ appId: string; innerPath: string; resolving: boolean }>()
const {
  t,
  app,
  mediaBlocked,
  attempt,
  iframeStatus,
  broken,
  loaderText,
  iframeSrc,
  frameKey,
  iframeAllow,
  onIframeLoad,
  onIframeError,
} = useMiniAppFrame(props)
const emit = defineEmits<{ broken: [value: boolean]; leave: [] }>()
watch(broken, (value) => emit('broken', value), { immediate: true })
</script>
<template>
  <div v-if="mediaBlocked" role="note">
    <ShieldCheck :size="32" />{{ t('torMedia.miniAppBlocked') }}
  </div>
  <template v-else-if="app">
    <iframe
      :key="frameKey"
      ref="iframeRef"
      :title="app.manifest.name"
      :src="iframeSrc"
      credentialless
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
      :allow="iframeAllow"
      referrerpolicy="no-referrer"
      allowfullscreen
      :inert="iframeStatus !== 'ready'"
      @load="onIframeLoad"
      @error="onIframeError"
    />
    <div v-if="iframeStatus !== 'ready'" role="status">
      <OrbitLoader v-if="!broken" /><strong>{{ loaderText }}</strong>
      <template v-if="broken">
        <OrbitButton @click="attempt++">{{ t('help.retry') }}</OrbitButton>
        <OrbitButton variant="ghost" @click="$emit('leave')">{{ t('miniapps.close') }}</OrbitButton>
      </template>
    </div>
  </template>
  <div v-else role="status">
    <OrbitLoader v-if="resolving" />{{ t(resolving ? 'miniapps.loading' : 'miniapps.appNotFound') }}
  </div>
</template>
