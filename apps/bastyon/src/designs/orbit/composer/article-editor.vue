<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { FileCode2 } from '@lucide/vue'
import ArticleWorkspace from '@/ui/article/article-workspace.vue'
import ArticleBody from '../media/article-body.vue'
import { useTemplateRef, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { EditorContent } from '@tiptap/vue-3'
import {
  Bold,
  Italic,
  Link,
  Heading2,
  Heading3,
  Quote,
  Code,
  List,
  ListOrdered,
  Minus,
  ImagePlus,
  Plus,
} from '@lucide/vue'
import {
  useArticleEditor,
  type ArticleEditorProps,
  type ArticleEditorEvents,
} from '@/features/posts/composer/use-article-editor'
import { articleExtensions } from '@/features/posts/composer/article-extensions'
import { vFieldList } from '../overlays/field-list'
import OrbitButton from '../controls/orbit-button.vue'
import ArticleNode from './article-node.vue'
import { SC_Article } from './article.styled'
const ImageEditor = defineAsyncComponent(() => import('./image-editor.vue'))
const props = defineProps<ArticleEditorProps>()
const emit = defineEmits<ArticleEditorEvents & { (e: 'escape'): void }>()
const { t } = useI18n()
const icons: Record<string, Component> = {
  markdown: FileCode2,
  bold: Bold,
  italic: Italic,
  link: Link,
  h2: Heading2,
  h3: Heading3,
  quote: Quote,
  code: Code,
  ul: List,
  ol: ListOrdered,
  hr: Minus,
  image: ImagePlus,
}
const {
  editor,
  insertMarkdown,
  busy,
  linkEditing,
  inlineItems,
  linkDraft,
  applyLink,
  cancelLink,
  blockListOpen,
  closeBlockList,
  blockMenuOpen,
  blockItems,
  blockIndex,
  runBlock,
  onImagesPicked,
  uploading,
} = useArticleEditor(props, emit, articleExtensions(ArticleNode, ArticleNode))
const toolbar = useTemplateRef<HTMLElement>('toolbar')
// В длинной статье панель инструментов может быть за экраном.
// Для команды "/" привязываем список к текущему абзацу.
function blockAnchor() {
  const current = editor.value
  if (!current || blockMenuOpen.value) return toolbar.value
  const { $from } = current.state.selection
  const node = $from.depth ? current.view.nodeDOM($from.before(1)) : null
  return node instanceof HTMLElement ? node : toolbar.value
}
// ProseMirror обрабатывает Escape даже без открытого меню.
function escape(event: KeyboardEvent) {
  if (blockListOpen.value || event.isComposing || linkEditing.value) return
  event.stopPropagation()
  emit('escape')
}
</script>
<template>
  <ArticleWorkspace
    :image-editor="ImageEditor"
    :disabled="disabled"
    :caption="caption"
    :cover="cover"
    :uploading="busy"
    @update:caption="emit('update:caption', $event)"
    @update:cover="emit('update:cover', $event)"
    @processing="emit('processing', $event)"
    @import="insertMarkdown"
  >
    <template #preview
      ><ArticleBody :content="JSON.stringify(modelValue ?? { blocks: [] })"
    /></template>
    <SC_Article>
      <div ref="toolbar" role="toolbar" :aria-label="t('articleEditor.format')" class="row">
        <OrbitButton
          :variant="blockListOpen ? 'primary' : 'soft'"
          :disabled="disabled"
          :aria-expanded="blockListOpen"
          :icon-label="t('articleEditor.addBlock')"
          :title="t('articleEditor.addBlock')"
          @mousedown.prevent
          @click="blockMenuOpen = !blockMenuOpen"
          ><Plus :size="18"
        /></OrbitButton>
        <OrbitButton
          v-for="item in inlineItems"
          :key="item.key"
          :variant="item.active() ? 'primary' : 'ghost'"
          :disabled="disabled"
          :aria-pressed="item.active()"
          :title="t(item.label)"
          :icon-label="t(item.label)"
          @mousedown.prevent
          @click="item.run()"
          ><component :is="icons[item.key]" :size="18"
        /></OrbitButton>
      </div>
      <input
        v-if="linkEditing"
        ref="linkInputRef"
        v-model="linkDraft"
        type="url"
        :aria-label="t('articleEditor.link')"
        :placeholder="t('articleEditor.linkPlaceholder')"
        @keydown.enter.prevent="applyLink"
        @keydown.esc.prevent.stop="cancelLink"
        @blur="applyLink"
      />
      <div
        v-if="blockListOpen"
        ref="blockListRef"
        v-field-list="{ anchor: blockAnchor(), dismiss: closeBlockList }"
        class="suggest"
        @mousedown.prevent
      >
        <button
          type="button"
          v-for="(item, i) in blockItems"
          :key="item.key"
          :data-active="i === blockIndex"
          :disabled="disabled"
          @click="runBlock(item)"
        >
          <component :is="icons[item.key]" :size="18" />{{ t(item.label) }}
        </button>
      </div>
      <div @keydown.esc.capture="escape"><EditorContent :editor="editor" /></div>
      <input
        ref="imageInputRef"
        type="file"
        accept="image/*"
        multiple
        hidden
        :disabled="disabled"
        :aria-label="t('articleEditor.image')"
        @change="onImagesPicked"
      />
      <small role="status" v-if="uploading">{{ t('articleEditor.imageUploading') }}</small>
    </SC_Article>
  </ArticleWorkspace>
</template>
