<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronDown, ChevronRight, FileText } from '@lucide/vue'
import type { HelpTocNode as TocNode } from '@/helpers/help/help-types'
import { useHelpTree, revealContentsRow } from '@/features/help/help-tree'
const props = defineProps<{ node: TocNode }>()
const tree = useHelpTree()
const active = computed(() => tree.current.value === props.node.id)
const open = computed(() => tree.expanded.value.has(props.node.id))
const row = ref<HTMLElement | null>(null)
watch(
  [active, row],
  ([selected, el]) => {
    if (selected) revealContentsRow(el)
  },
  { flush: 'post' }
)
</script>
<template>
  <li>
    <div ref="row" class="row" :class="{ active, draft: node.draft }">
      <button
        v-if="node.children.length"
        :aria-expanded="open"
        :aria-label="node.label"
        @click="tree.toggle(node.id)"
      >
        <ChevronDown v-if="open" :size="17" /><ChevronRight v-else :size="17" />
      </button>
      <FileText v-else :size="15" />
      <RouterLink
        :to="'/help/' + node.id"
        :aria-current="active ? 'page' : undefined"
        @click="node.children.length && tree.expand(node.id)"
        >{{ node.label }}</RouterLink
      >
    </div>
    <ul v-if="open && node.children.length">
      <HelpTocNode v-for="child in node.children" :key="child.id" :node="child" />
    </ul>
  </li>
</template>
