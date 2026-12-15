<script setup lang="ts">
import type { Component } from 'vue'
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
import OrbitButton from '../controls/orbit-button.vue'
import ArticleNode from './article-node.vue'
import { SC_Article } from './article.styled'
const props = defineProps<ArticleEditorProps>()
const emit = defineEmits<ArticleEditorEvents & { (e: 'escape'): void }>()
const { t } = useI18n()
const icons: Record<string, Component> = {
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
  linkEditing,
  inlineItems,
  linkDraft,
  applyLink,
  cancelLink,
  blockListOpen,
  blockMenuOpen,
  blockItems,
  blockIndex,
  runBlock,
  onImagesPicked,
  uploading,
} = useArticleEditor(props, emit, articleExtensions(ArticleNode, ArticleNode))
// ProseMirror обрабатывает Escape даже без открытого меню.
function escape(event: KeyboardEvent) {
  if (blockListOpen.value || event.isComposing || linkEditing.value) return
  event.stopPropagation()
  emit('escape')
}
</script>
<template>
  <SC_Article>
    <div role="toolbar" :aria-label="t('articleEditor.format')" class="row">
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
    <div v-if="blockListOpen" ref="blockListRef" class="suggest">
      <button
        type="button"
        v-for="(item, i) in blockItems"
        :key="item.key"
        :data-active="i === blockIndex"
        :disabled="disabled"
        @mousedown.prevent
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
</template>
