<script setup lang="ts">
import { computed } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import OrbitButton from '../controls/orbit-button.vue'
const props = defineProps(nodeViewProps)
const { t } = useI18n()
const { mediaBlocked } = useTorMedia()
const type = computed(() => {
  try {
    return String(JSON.parse(String(props.node.attrs.block)).type ?? '')
  } catch {
    return ''
  }
})
</script>
<template>
  <NodeViewWrapper>
    <div class="box" contenteditable="false" :data-selected="selected">
      <template v-if="node.type.name === 'articleImage'">
        <img
          v-if="!mediaBlocked && safeHttpImageUrl(node.attrs.src)"
          :src="safeHttpImageUrl(node.attrs.src)!"
          referrerpolicy="no-referrer"
          :alt="node.attrs.caption"
          data-drag-handle
          draggable="false" />
        <div class="row">
          <input
            :readonly="!editor.isEditable"
            :value="node.attrs.caption"
            :placeholder="t('articleEditor.imageCaption')"
            :aria-label="t('articleEditor.imageCaption')"
            @input="updateAttributes({ caption: ($event.target as HTMLInputElement).value })"
          />
          <OrbitButton
            v-if="editor.isEditable"
            variant="ghost"
            :icon-label="t('articleEditor.removeImage')"
            @click="deleteNode()"
            ><X :size="18"
          /></OrbitButton></div
      ></template>
      <span v-else>{{
        type === 'table' ? t('articleEditor.rawTable') : t('articleEditor.rawBlock', { type })
      }}</span>
    </div>
  </NodeViewWrapper>
</template>
