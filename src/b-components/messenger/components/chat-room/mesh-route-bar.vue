<template>
  <SC_MeshRouteBar role="status">
    <SC_MeshRouteText>📡 {{ text }}</SC_MeshRouteText>
    <SC_MeshRouteAction v-if="action" type="button" @click="action.run">
      {{ action.label }}
    </SC_MeshRouteAction>
  </SC_MeshRouteBar>
</template>

<script setup lang="ts">
/**
 * Mesh-маршруты собеседника в обычном чате: через что уйдёт сообщение и как
 * это поменять. Сервер чатов недоступен — через mesh-сеть сам (первую
 * готовую: Reticulum, MeshCore, Meshtastic); на связи — можно выбрать mesh
 * вручную. Ни одна сеть не готова — предложить открыть страницу mesh-сетей.
 */
import { useRouter } from 'vue-router'
import type { ActiveMeshRoute } from '@/features/messenger/store/messenger-store/use-mesh-routes'
import { SC_MeshRouteAction, SC_MeshRouteBar, SC_MeshRouteText } from './mesh-route-bar.styled'

const props = defineProps<{ route: ActiveMeshRoute }>()
const emit = defineEmits<{ toggle: [] }>()

import { useMeshRouteLabel } from '@/features/messenger/room/use-mesh-route-label'
const router = useRouter()
const { text, action } = useMeshRouteLabel(
  props,
  () => emit('toggle'),
  (net) => void router.push({ path: '/mesh', query: { net } })
)
</script>
