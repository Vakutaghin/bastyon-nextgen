<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import { layerRoot } from '@/services/layers/layer-root'
import { useDialog } from '@/services/layers/use-dialog'
import { SC_Shade, SC_Panel } from './styled'

defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
const id = useId()
const target = layerRoot()
const { t } = useI18n()
const { setBackdrop, setDialog, start, outside } = useDialog(
  () => true,
  () => emit('close')
)
</script>
<template>
  <Teleport :to="target">
    <SC_Shade :ref="setBackdrop" @pointerdown="start" @click.self="outside">
      <SC_Panel
        :ref="setDialog"
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        :aria-labelledby="id"
      >
        <div class="row heading">
          <strong :id="id">{{ title }}</strong>
          <button type="button" :aria-label="t('common.close')" @click="emit('close')">
            <X :size="19" />
          </button>
        </div>
        <slot />
      </SC_Panel>
    </SC_Shade>
  </Teleport>
</template>
