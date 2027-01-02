<template>
  <SC_SearchNav
    v-if="!fromMenu"
    type="button"
    :aria-label="title"
    :title="title"
    @click="open = true"
    ><DownloadOutlined
  /></SC_SearchNav>
  <Modal :open="open" :title="title" :footer="null" @cancel="close">
    <SC_ExportForm @submit.prevent="run">
      <label
        >{{ t('messenger.export.kind') }}
        <UiSelect
          v-model:value="kind"
          :disabled="busy"
          :options="[
            { value: 'all', label: t('messenger.export.everything') },
            { value: 'text', label: t('messenger.export.text') },
            { value: 'image', label: t('messenger.notifyImage') },
            { value: 'audio', label: t('messenger.notifyAudio') },
          ]"
        />
      </label>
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
      <button type="submit" :disabled="busy || !dialogs.length">
        {{ t('messenger.export.save') }}
      </button>
    </SC_ExportForm>
  </Modal>
</template>

<script setup lang="ts">
import UiSelect from '@/ui/select'
import Modal from '@/components/modal'
import { DownloadOutlined } from '@/components/icons'
import { SC_SearchNav, SC_ExportForm } from './styled'
import { useChatExport } from '@/features/messenger/room/use-chat-export'
const props = defineProps<{ roomId?: string; fromMenu?: boolean }>()
const { t, open, busy, progress, from, to, kind, title, dialogs, run, close } = useChatExport(props)
defineExpose({
  show: () => {
    open.value = true
  },
})
</script>
