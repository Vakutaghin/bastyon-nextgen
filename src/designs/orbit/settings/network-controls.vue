<script setup lang="ts">
import { ref } from 'vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import IpfsBrowser from '../files/ipfs-browser.vue'
import TorControls from './tor-controls.vue'
import IpfsControls from './ipfs-controls.vue'
import Confirmation from '../actions/confirmation.vue'
import { SC_Panel } from './styled'
import { provideQuestion } from './use-question'
defineProps<{ kind: 'ipfs' | 'tor' }>()
const emit = defineEmits<{ close: [] }>()
const { question } = provideQuestion()
const browser = ref(false)
</script>
<template>
  <IpfsBrowser v-if="browser" @close="emit('close')" />
  <OrbitDialog
    placement="form"
    v-else
    :open="true"
    :title="kind === 'tor' ? 'Tor' : 'IPFS'"
    @update:open="emit('close')"
  >
    <SC_Panel>
      <TorControls v-if="kind === 'tor'" />
      <IpfsControls v-else @close="emit('close')" @browser="browser = true" />
    </SC_Panel>
  </OrbitDialog>
  <Confirmation v-if="question" :question="question" @close="question = undefined" />
</template>
