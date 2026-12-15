<script setup lang="ts">
import { Comment, h, useSlots } from 'vue'
import { layerRoot } from '@/services/layers/layer-root'
import { useElementRef, useTriggerElement } from '@/services/layers/trigger'
import { useTooltip } from '@/services/layers/use-tooltip'
import type { TooltipProps } from '@/services/layers/tooltip-types'
import { SC_Tooltip } from './styled'

const props = defineProps<TooltipProps & { title: string }>()
const slots = useSlots()
const target = layerRoot()
const trigger = useTriggerElement()
const { el, setRef } = useElementRef()
const { id, visible, describedBy, triggerHandlers, panelHandlers } = useTooltip(
  props,
  () => !!props.title,
  trigger.el,
  el
)

function renderTrigger() {
  return (
    trigger.render(slots.default?.(), {
      ...triggerHandlers,
      'aria-describedby': describedBy.value,
    }) ?? h(Comment)
  )
}
</script>

<template>
  <component :is="renderTrigger()" />
  <Teleport :to="target">
    <SC_Tooltip v-if="visible" :id="id" :ref="setRef" role="tooltip" v-bind="panelHandlers">
      {{ title }}
    </SC_Tooltip>
  </Teleport>
</template>
