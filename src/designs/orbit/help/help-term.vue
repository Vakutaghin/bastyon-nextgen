<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { usePopup } from '@/services/layers/use-popup'
import { useElementRef } from '@/services/layers/trigger'
import { layerRoot } from '@/services/layers/layer-root'
import { useHelpView, helpHref } from '@/features/help/help-view'
import HelpBlocks from './help-blocks.vue'
import { SC_Definition } from './reading.styled'

const props = defineProps<{ anchor: string }>()
const { t } = useI18n()
const view = useHelpView()
const router = useRouter()
const entry = computed(() => view.library.value?.glossary.get(props.anchor))
const target = computed(() => ({ kind: 'term' as const, anchor: props.anchor }))
const portal = layerRoot()
const button = ref<HTMLElement | null>(null)
const panel = useElementRef()
const { id, isOpen, setOpen, triggerHandlers, panelHandlers } = usePopup(
  { trigger: ['hover', 'click'], mouseEnterDelay: 0.2 },
  () => {},
  button,
  panel.el,
  { kind: 'popover', defaultPlacement: 'top', offset: 8 }
)
function more(e: MouseEvent) {
  if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  setOpen(false)
  view.navigate(target.value)
}
</script>
<template>
  <template v-if="entry">
    <button
      ref="button"
      class="term"
      type="button"
      aria-haspopup="dialog"
      :aria-expanded="isOpen"
      :aria-controls="isOpen ? id : undefined"
      v-bind="triggerHandlers"
    >
      <slot />
    </button>
    <Teleport :to="portal">
      <SC_Definition
        v-if="isOpen"
        :ref="panel.setRef"
        :id="id"
        role="dialog"
        :aria-label="entry.term"
        v-bind="panelHandlers"
      >
        <strong>{{ entry.term }}</strong>
        <HelpBlocks :blocks="entry.blocks" />
        <a :href="router.resolve(helpHref(target)).href" @click="more">{{ t('help.term.more') }}</a>
      </SC_Definition>
    </Teleport>
  </template>
  <slot v-else />
</template>
