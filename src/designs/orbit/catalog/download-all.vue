<script setup lang="ts">
import { Download, CircleCheck } from '@lucide/vue'
import OrbitButton from '../controls/orbit-button.vue'
import { useBatchDownload, type BatchDownloadProps } from '@/features/media/use-batch-download'
import { useAuthStore } from '@/blockchain/store/auth-store'
const auth = useAuthStore()
defineEmits<{ login: [] }>()
const props = withDefaults(defineProps<BatchDownloadProps>(), { complete: true })
const { store, media, allMine, batchProgress, label, onClick } = useBatchDownload(props)
</script>
<template>
  <OrbitButton
    v-if="store.available && media.length"
    variant="soft"
    :busy="!!batchProgress"
    :disabled="allMine"
    :class="{ aux: !batchProgress }"
    :title="label"
    :aria-label="label"
    data-testid="offline-download-all"
    @click="auth.isUserAuthenticated ? onClick() : $emit('login')"
  >
    <component :is="allMine ? CircleCheck : Download" :size="18" />{{ label }}</OrbitButton
  >
</template>
