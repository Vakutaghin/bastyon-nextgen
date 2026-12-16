<script setup lang="ts">
import { useMeshKeyWarning } from '@/features/messenger/room/use-mesh-key-warning'
import { SC_MeshRouteAction, SC_MeshRouteBar } from '../chat-room/mesh-route-bar.styled'

const props = defineProps<{ id: string }>()
const { t, conflict, busy, resolve } = useMeshKeyWarning(props)
</script>
<template>
  <SC_MeshRouteBar v-if="conflict" :key="conflict.id + conflict.candidate" role="alert">
    <details>
      <summary>{{ t('mesh.chat.keyConflict') }}</summary>
      <p>
        {{ t('mesh.chat.savedKey') }} <code>{{ conflict.expected }}</code>
      </p>
      <p>
        {{ t('mesh.chat.receivedKey') }} <code>{{ conflict.received }}</code>
      </p>
      <SC_MeshRouteAction
        type="button"
        :disabled="busy"
        @click="resolve(conflict.id, conflict.candidate)"
      >
        {{ conflict.action }}
      </SC_MeshRouteAction>
      <SC_MeshRouteAction
        v-if="!conflict.signed"
        type="button"
        :disabled="busy"
        @click="resolve(conflict.id, conflict.candidate, true)"
      >
        {{ t('mesh.chat.keepKey') }}
      </SC_MeshRouteAction>
    </details>
  </SC_MeshRouteBar>
</template>
