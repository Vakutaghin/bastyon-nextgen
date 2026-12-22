<script setup lang="ts">
import { useId, watch } from 'vue'
import { Check, ChevronDown } from '@lucide/vue'
import { layerRoot } from '@/services/layers/layer-root'
import OrbitButton from '../controls/orbit-button.vue'
import { useMenu, type MenuItem } from './use-menu'
import { SC_Menu } from './styled'

defineProps<{ label: string; compact?: boolean; items: readonly MenuItem[] }>()
const emit = defineEmits<{ select: [id: string]; visibility: [open: boolean] }>()
const id = useId()
const target = layerRoot()
const { open, setTrigger, setPanel, show, close, onKey } = useMenu()
watch(open, (value) => emit('visibility', value))
function select(key: string) {
  close()
  emit('select', key)
}
</script>

<template>
  <OrbitButton
    :ref="setTrigger"
    variant="ghost"
    :icon-label="compact ? label : undefined"
    aria-haspopup="menu"
    :aria-expanded="open"
    :aria-controls="open ? id : undefined"
    :aria-label="label"
    :disabled="!items.length"
    @click="open ? close() : show()"
    @keydown.down.prevent="show()"
    @keydown.up.prevent="show('End')"
  >
    <slot>{{ label }}</slot
    ><ChevronDown v-if="!compact" :size="16" aria-hidden="true" />
  </OrbitButton>
  <Teleport :to="target">
    <SC_Menu
      v-if="open"
      :id="id"
      :ref="setPanel"
      role="menu"
      :aria-label="label"
      tabindex="-1"
      @keydown="onKey"
    >
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        :role="item.checked == null ? 'menuitem' : 'menuitemradio'"
        :aria-checked="item.checked"
        tabindex="-1"
        :disabled="item.disabled"
        @click="select(item.id)"
      >
        {{ item.label }} <Check v-if="item.checked" :size="18" aria-hidden="true" />
      </button>
    </SC_Menu>
  </Teleport>
</template>
