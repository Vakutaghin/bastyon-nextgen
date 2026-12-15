<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Ellipsis } from '@lucide/vue'
import { useAuthStore } from '@/blockchain'
import { useMediaActions } from '@/features/media/use-media-actions'
import type { AdaptedPost } from '@/types/adapted-post'
import OrbitMenu from '../overlays/orbit-menu.vue'
const props = defineProps<{ post: AdaptedPost; playable?: boolean }>()
const emit = defineEmits<{ login: []; start: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const menu = useMediaActions(props)
const items = computed(() => [
  ...(props.playable ? [{ id: 'start', label: t('media.playAll') }] : []),
  ...menu.items.value.map(({ key, label }) => ({ id: key, label })),
])
function select(id: string) {
  if (id === 'start') return emit('start')
  if (!auth.isUserAuthenticated && !['copy-link', 'next', 'end'].includes(id)) return emit('login')
  menu.select(id)
}
</script>
<template>
  <OrbitMenu :items="items" :label="t('media.actions')" compact @select="select"
    ><Ellipsis :size="20"
  /></OrbitMenu>
</template>
