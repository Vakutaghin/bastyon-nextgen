<script setup lang="ts">
import { Capacitor } from '@capacitor/core'
import AndroidLinkMenu from '../overlays/android-link-menu.vue'
import ClientLayout from '../layout/client-layout.vue'
import SessionWindows from './session-windows.vue'
import { provideSession } from './use-session'
const isAndroid = Capacitor.getPlatform() === 'android'
provideSession()
</script>
<template>
  <ClientLayout />
  <SessionWindows />
  <AndroidLinkMenu v-if="isAndroid" />
</template>
