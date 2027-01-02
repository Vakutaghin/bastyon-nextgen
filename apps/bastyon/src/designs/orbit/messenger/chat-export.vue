<script setup lang="ts">
import UiSelect from '@/ui/select'
import { onMounted, watch } from 'vue'
import { useChatExport } from '@/features/messenger/room/use-chat-export'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Settings } from './settings.styled'
const props = defineProps<{ roomId?: string }>()
const emit = defineEmits<{ close: [] }>()
const { t, open, busy, progress, from, to, kind, title, dialogs, run, close } = useChatExport(props)
onMounted(() => {
  open.value = true
})
watch(open, (v) => {
  if (!v) emit('close')
})
</script>
<template>
  <OrbitDialog :open="open" :title="title" @update:open="close">
    <SC_Settings>
      <label
        >{{ t('messenger.export.kind')
        }}<UiSelect
          v-model:value="kind"
          :disabled="busy"
          :options="[
            { value: 'all', label: t('messenger.export.everything') },
            { value: 'text', label: t('messenger.export.text') },
            { value: 'image', label: t('messenger.notifyImage') },
            { value: 'audio', label: t('messenger.notifyAudio') },
          ]"
      /></label>
      <label
        >{{ t('messenger.export.from')
        }}<input v-model="from" type="date" :max="to || undefined" :disabled="busy"
      /></label>
      <label
        >{{ t('messenger.export.to')
        }}<input v-model="to" type="date" :min="from || undefined" :disabled="busy"
      /></label>
      <p>{{ t('messenger.export.hint') }}</p>
      <p v-if="busy" role="status">{{ progress }}</p>
    </SC_Settings>
    <template #actions>
      <OrbitButton variant="ghost" @click="close">{{ t('messenger.cancel') }}</OrbitButton>
      <OrbitButton
        data-testid="export-save"
        :busy="busy"
        :disabled="!dialogs.length || !!(from && to && from > to)"
        @click="run"
        >{{ t('messenger.export.save') }}</OrbitButton
      >
    </template>
  </OrbitDialog>
</template>
