<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import { scrollReader } from '@/helpers/a11y/scroll-reader'
import { layerRoot } from '@/services/layers/layer-root'
import OrbitButton from '../controls/orbit-button.vue'
import { useDialog } from './use-dialog'
import { SC_Backdrop, SC_Dialog } from './styled'

const props = defineProps<{
  title: string
  persistent?: boolean
  ignoreBack?: boolean
  placement?: 'left' | 'right' | 'top' | 'reader' | 'editor' | 'cover' | 'form'
}>()
const open = defineModel<boolean>('open', { required: true })
const id = useId()
const { t } = useI18n()
const target = layerRoot()
const { setBackdrop, setDialog, start, outside } = useDialog(
  () => open.value,
  () => {
    if (!props.persistent) open.value = false
  },
  { ignoreBack: props.ignoreBack }
)
</script>

<template>
  <Teleport :to="target">
    <SC_Backdrop
      v-if="open"
      :data-placement="placement"
      :ref="setBackdrop"
      @pointerdown="start"
      @click.self="outside"
    >
      <SC_Dialog
        :ref="setDialog"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="id"
        tabindex="-1"
      >
        <header>
          <h2 :id="id">{{ title }}</h2>
          <slot name="context" />
          <OrbitButton
            v-if="!persistent"
            variant="ghost"
            :icon-label="t('common.close')"
            @click="open = false"
          >
            <X :size="21" aria-hidden="true" />
          </OrbitButton>
        </header>
        <div
          :tabindex="placement === 'reader' ? -1 : undefined"
          @keydown.self="placement === 'reader' && scrollReader($event)"
          :data-autofocus="placement === 'reader' || undefined"
        >
          <slot />
        </div>
        <footer v-if="$slots.actions"><slot name="actions" /></footer>
      </SC_Dialog>
    </SC_Backdrop>
  </Teleport>
</template>
