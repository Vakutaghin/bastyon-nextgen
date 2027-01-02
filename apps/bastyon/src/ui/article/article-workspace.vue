<script setup lang="ts">
import { ref, useTemplateRef, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { Crop, Eye, FileUp, ImagePlus, Pencil, Trash2 } from '@lucide/vue'
import { useArticleCover } from './use-article-cover'
import ArticleHeading from './article-heading.vue'
import { SC_ArticleTools, SC_Workspace } from './styled'

const props = defineProps<{
  caption: string
  cover: string
  disabled?: boolean
  uploading: boolean
  imageEditor: Component
}>()
const emit = defineEmits<{
  'update:caption': [value: string]
  'update:cover': [value: string]
  processing: [active: boolean]
  import: [file: File]
}>()
const { t } = useI18n()
const preview = ref(false)
const markdown = useTemplateRef<HTMLInputElement>('markdown')
const { src, busy, file, editing, pick, paste, apply, canCrop, crop } = useArticleCover(
  props,
  (value) => emit('update:cover', value),
  (active) => emit('processing', active)
)

function importFile() {
  const input = markdown.value
  if (!input) return
  const selected = input.files?.[0]
  input.value = ''
  if (selected && !props.disabled && !props.uploading && !busy.value) emit('import', selected)
}
</script>
<template>
  <SC_Workspace>
    <SC_ArticleTools>
      <template v-if="!preview">
        <button type="button" :disabled="disabled || busy" @click="file?.click()">
          <ImagePlus :size="17" />{{ t(cover ? 'videoCover.change' : 'articleEditor.addCover') }}
        </button>
        <button
          v-if="canCrop"
          type="button"
          :disabled="disabled || busy"
          :aria-label="t('imageEditor.crop')"
          :title="t('imageEditor.crop')"
          @click="crop"
        >
          <Crop :size="17" />
        </button>
        <button
          v-if="cover"
          type="button"
          :disabled="disabled || busy"
          :aria-label="t('articleEditor.removeCover')"
          :title="t('articleEditor.removeCover')"
          @click="emit('update:cover', '')"
        >
          <Trash2 :size="17" />
        </button>
        <button
          type="button"
          :disabled="disabled || uploading || busy"
          @mousedown.prevent
          @click="markdown?.click()"
        >
          <FileUp :size="17" />{{ t('articleEditor.importMarkdown') }}
        </button>
      </template>
      <button
        type="button"
        class="preview-toggle"
        :disabled="disabled || uploading || busy"
        @click="preview = !preview"
      >
        <component :is="preview ? Pencil : Eye" :size="17" />{{
          t(preview ? 'articleEditor.backToEdit' : 'articleEditor.preview')
        }}
      </button>
    </SC_ArticleTools>
    <input
      type="file"
      ref="file"
      :disabled="disabled || busy"
      hidden
      accept="image/png,image/jpeg,image/webp,image/gif"
      :aria-label="t('articleEditor.addCover')"
      @change="pick"
    />
    <input
      type="file"
      ref="markdown"
      :disabled="disabled || uploading || busy"
      hidden
      accept=".md,.markdown,text/markdown"
      :aria-label="t('articleEditor.importMarkdown')"
      @change="importFile"
    />
    <section v-if="preview" data-testid="article-preview-body">
      <ArticleHeading v-if="src || caption.trim()" :image="src" :title="caption.trim()" />
      <slot name="preview" />
    </section>
    <div v-show="!preview">
      <ArticleHeading :image="src" :title="caption" @paste="paste" @dragover.prevent @drop="paste">
        <input
          class="article-title"
          dir="auto"
          :value="caption"
          :disabled="disabled"
          :placeholder="t('postComposer.articleTitlePlaceholder')"
          :aria-label="t('postComposer.articleTitlePlaceholder')"
          @input="emit('update:caption', ($event.target as HTMLInputElement).value)"
        />
      </ArticleHeading>
      <slot />
    </div>
    <component
      v-if="editing"
      :is="imageEditor"
      open
      initial-crop
      :image="editing"
      @apply="apply"
      @close="editing = ''"
    />
  </SC_Workspace>
</template>
