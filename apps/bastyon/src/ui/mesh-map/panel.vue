<template>
  <SC_Tools v-if="auth.address">
    <details :key="auth.address" data-testid="mesh-map" @toggle="toggle">
      <summary>{{ t('mesh.map.title') }}</summary>
      <MapView v-if="open" :key="auth.address" :owner="auth.address" />
    </details>
  </SC_Tools>
</template>
<script setup lang="ts">
import { defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { SC_Tools } from '../meshtastic/tools.styled'
const MapView = defineAsyncComponent(() => import('./view.vue'))
const auth = useAuthStore()
const { t } = useI18n()
const open = ref(false)
watch(
  () => auth.address,
  () => (open.value = false),
  { flush: 'sync' }
)
function toggle(event: Event) {
  open.value = (event.currentTarget as HTMLElement).hasAttribute('open')
}
</script>
