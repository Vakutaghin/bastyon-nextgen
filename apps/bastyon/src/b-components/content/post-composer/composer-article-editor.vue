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
    <template #preview><BlockContent :content="modelValue" /></template>
    <SC_ArticleEditor :class="{ disabled }">
      <!-- Редактор статьи, как у Medium: без рамок и панелей. Выделили текст —
         панель над ним; на пустой строке «+» или «/» — заголовок, список, цитата,
         код, разделитель, картинка. Markdown по ходу: «## », «- », «1. », «> »,
         «```», «---». Картинку можно вставить и перетащить в текст. -->
      <EditorContent :editor="editor" />

      <BubbleMenu
        v-if="editor"
        class="article-menu"
        :editor="editor"
        :should-show="showBubble"
        :options="{ placement: 'top' }"
      >
        <SC_Bubble role="toolbar" :aria-label="t('articleEditor.format')">
          <template v-if="!linkEditing">
            <SC_BubbleButton
              v-for="item in inlineItems"
              :key="item.key"
              type="button"
              :class="{ active: item.active() }"
              :aria-label="t(item.label)"
              :aria-pressed="item.active()"
              :title="t(item.label)"
              @mousedown.prevent
              @click="item.run()"
            >
              <component :is="icons[item.key]" />
            </SC_BubbleButton>
          </template>
          <SC_LinkInput
            v-else
            ref="linkInputRef"
            v-model="linkDraft"
            type="url"
            :placeholder="t('articleEditor.linkPlaceholder')"
            :aria-label="t('articleEditor.link')"
            @keydown.enter.prevent="applyLink"
            @keydown.esc.prevent.stop="cancelLink"
            @blur="applyLink"
          />
        </SC_Bubble>
      </BubbleMenu>

      <FloatingMenu
        v-if="editor"
        class="article-menu"
        :editor="editor"
        :should-show="showFloating"
        :options="{ placement: 'bottom-start' }"
      >
        <SC_BlockMenu>
          <SC_BlockToggle
            type="button"
            :class="{ open: blockListOpen }"
            :aria-label="t('articleEditor.addBlock')"
            :aria-expanded="blockListOpen"
            :title="t('articleEditor.addBlock')"
            @mousedown.prevent
            @click="blockMenuOpen = !blockMenuOpen"
          >
            <PlusOutlined />
          </SC_BlockToggle>
          <SC_BlockList
            v-if="blockListOpen"
            ref="blockListRef"
            v-anchored="{ placement: 'bottomLeft', offset: 6 }"
            role="menu"
            :aria-label="t('articleEditor.addBlock')"
          >
            <SC_BlockItem
              v-for="(item, index) in blockItems"
              :key="item.key"
              type="button"
              role="menuitem"
              :class="{ active: index === blockIndex }"
              @mousedown.prevent
              @mouseenter="blockIndex = index"
              @click="runBlock(item)"
            >
              <component :is="icons[item.key]" />
              <span>{{ t(item.label) }}</span>
            </SC_BlockItem>
          </SC_BlockList>
        </SC_BlockMenu>
      </FloatingMenu>

      <input
        ref="imageInputRef"
        type="file"
        accept="image/*"
        multiple
        hidden
        :aria-label="t('articleEditor.image')"
        :disabled="disabled"
        @change="onImagesPicked"
      />
      <SC_ArticleStatus v-if="uploading > 0" role="status">
        {{ t('articleEditor.imageUploading') }}
      </SC_ArticleStatus>
    </SC_ArticleEditor>
  </ArticleWorkspace>
</template>

<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { FileCode2 } from '@lucide/vue'
import ArticleWorkspace from '@/ui/article/article-workspace.vue'
import BlockContent from '@/b-components/content/block-content/block-content.vue'
import { EditorContent } from '@tiptap/vue-3'
import { useI18n } from 'vue-i18n'
import { BubbleMenu, FloatingMenu } from '@tiptap/vue-3/menus'
import {
  BoldIcon,
  CodeOutlined,
  DividerIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  PictureOutlined,
  PlusOutlined,
  QuoteIcon,
} from '@/components/icons'
import { vAnchored } from '@/components/ui-core/anchored'
import {
  SC_ArticleEditor,
  SC_ArticleStatus,
  SC_BlockItem,
  SC_BlockList,
  SC_BlockMenu,
  SC_BlockToggle,
  SC_Bubble,
  SC_BubbleButton,
  SC_LinkInput,
} from './composer-article-editor.styled'
import {
  useArticleEditor,
  type ArticleEditorProps,
  type ArticleEditorEvents,
} from '@/features/posts/composer/use-article-editor'

import type { Component } from 'vue'
import { articleExtensions } from '@/features/posts/composer/article-extensions'
import ArticleImageView from './article-image-view.vue'
import ArticleRawBlockView from './article-raw-block-view.vue'
const icons: Record<string, Component> = {
  markdown: FileCode2,
  bold: BoldIcon,
  italic: ItalicIcon,
  link: LinkIcon,
  h2: Heading2Icon,
  h3: Heading3Icon,
  quote: QuoteIcon,
  code: CodeOutlined,
  ul: ListIcon,
  ol: ListOrderedIcon,
  hr: DividerIcon,
  image: PictureOutlined,
}

const ImageEditor = defineAsyncComponent(() => import('./image-editor-modal.vue'))
const props = defineProps<ArticleEditorProps>()
const emit = defineEmits<ArticleEditorEvents>()
const { t } = useI18n()
const {
  editor,
  insertMarkdown,
  busy,
  linkEditing,
  inlineItems,
  linkDraft,
  applyLink,
  cancelLink,
  showBubble,
  showFloating,
  blockListOpen,
  blockMenuOpen,
  blockItems,
  blockIndex,
  runBlock,
  onImagesPicked,
  uploading,
} = useArticleEditor(props, emit, articleExtensions(ArticleImageView, ArticleRawBlockView))
</script>
