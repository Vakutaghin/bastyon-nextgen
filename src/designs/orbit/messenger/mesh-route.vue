<script setup lang="ts">
import { useRouter } from 'vue-router'
import type { ActiveMeshRoute } from '@/features/messenger/store/messenger-store/use-mesh-routes'
import { useMessengerStore } from '@/features/messenger/store'
import { useMeshRouteLabel } from '@/features/messenger/room/use-mesh-route-label'
import OrbitButton from '../controls/orbit-button.vue'
const props = defineProps<{ route: ActiveMeshRoute; room: string }>()
const store = useMessengerStore()
const router = useRouter()
const { text, action } = useMeshRouteLabel(
  props,
  () => store.toggleMeshRoute(props.room),
  (net) => void router.push({ path: '/mesh', query: { net } })
)
</script>
<template>
  <div class="notice" role="status">
    {{ text
    }}<OrbitButton v-if="action" variant="soft" @click="action.run">{{ action.label }}</OrbitButton>
  </div>
</template>
