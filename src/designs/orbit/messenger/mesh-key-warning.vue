<script setup lang="ts">
import { useMeshKeyWarning } from '@/features/messenger/room/use-mesh-key-warning'
import OrbitButton from '../controls/orbit-button.vue'

const props = defineProps<{ id: string }>()
const { t, conflict, busy, resolve } = useMeshKeyWarning(props)
</script>
<template>
  <div class="notice" v-if="conflict" :key="conflict.id + conflict.candidate" role="alert">
    <details>
      <summary>{{ t('mesh.chat.keyConflict') }}</summary>
      <p>
        {{ t('mesh.chat.savedKey') }} <code>{{ conflict.expected }}</code>
      </p>
      <p>
        {{ t('mesh.chat.receivedKey') }} <code>{{ conflict.received }}</code>
      </p>
      <OrbitButton type="button" :disabled="busy" @click="resolve(conflict.id, conflict.candidate)">
        {{ conflict.action }}
      </OrbitButton>
      <OrbitButton
        v-if="!conflict.signed"
        type="button"
        :disabled="busy"
        @click="resolve(conflict.id, conflict.candidate, true)"
      >
        {{ t('mesh.chat.keepKey') }}
      </OrbitButton>
    </details>
  </div>
</template>
