<template>
  <SC_ImagesBlock :class="{ disabled }" :aria-busy="disabled || undefined">
    <SC_Collage
      v-if="images.length"
      :grid-height="layout.height || 1"
      data-testid="composer-images"
    >
      <SC_CollageTile
        v-for="(cell, idx) in cells"
        :key="cell.img.id"
        :tile="cell.tile"
        :grid-height="layout.height || 1"
        :class="{ dragging: dragId === cell.img.id, target: dropIndex === idx }"
        :draggable="canReorder"
        data-testid="composer-image"
        @dragstart="onTileDragStart($event, cell.img.id)"
        @dragover="onTileDragOver($event, idx)"
        @dragleave="onTileDragLeave(idx)"
        @drop="onTileDrop($event, idx)"
        @dragend="onDragEnd"
      >
        <SC_CollageCell :tile="cell.tile" :grid-height="layout.height || 1">
          <img
            :src="cell.img.base64"
            :alt="t('postComposer.imageAlt')"
            draggable="false"
            @load="onImageLoad($event, cell.img)"
          />
          <SC_ImageRotate
            type="button"
            :aria-label="t('postComposer.rotateImage')"
            :disabled="disabled"
            @click="emit('rotate', cell.img.id)"
          >
            <RotateRightOutlined />
          </SC_ImageRotate>
          <SC_ImageEdit
            type="button"
            :aria-label="t('postComposer.editImage')"
            :disabled="disabled"
            @click="openEditor(cell.img)"
          >
            <EditOutlined />
          </SC_ImageEdit>
          <SC_ImageRemove
            type="button"
            :aria-label="t('postComposer.removeImage')"
            :disabled="disabled"
            @click="emit('remove', cell.img.id)"
          >
            ×
          </SC_ImageRemove>
        </SC_CollageCell>
      </SC_CollageTile>
    </SC_Collage>

    <SC_ImagesFooter>
      <SC_AddTile
        v-if="!full"
        :dragover="dragover && !disabled"
        :class="{ disabled }"
        data-testid="composer-images-add"
        @dragover="onAddDragOver"
        @dragleave.prevent="dragover = false"
        @drop.prevent.stop="onDrop"
      >
        <PlusOutlined />
        {{ t('postComposer.addImages') }}
        <input type="file" accept="image/*" multiple :disabled="disabled" @change="onChange" />
      </SC_AddTile>
      <SC_ImagesHint>
        {{
          canReorder
            ? t('postComposer.imagesLayoutHintReorder')
            : t('postComposer.imagesLayoutHint')
        }}
      </SC_ImagesHint>
      <HelpLink topic="post-images#layout" />
    </SC_ImagesFooter>
  </SC_ImagesBlock>

  <ImageEditorModal
    :open="!!editingId"
    :image="editingBase64"
    @apply="onEditApply"
    @close="editingId = null"
  />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { EditOutlined, PlusOutlined, RotateRightOutlined } from '@/components/icons'
import HelpLink from '@/b-components/help/help-link.vue'
import {
  SC_AddTile,
  SC_Collage,
  SC_CollageCell,
  SC_CollageTile,
  SC_ImageEdit,
  SC_ImageRemove,
  SC_ImageRotate,
  SC_ImagesBlock,
  SC_ImagesFooter,
  SC_ImagesHint,
} from './composer-images.styled'
import ImageEditorModal from './image-editor-modal.vue'
import {
  useImageLayout,
  type ImageLayoutProps,
  type ImageLayoutEvents,
} from '@/features/posts/composer/use-image-layout'

const props = defineProps<ImageLayoutProps>()
const emit = defineEmits<ImageLayoutEvents>()
const { t } = useI18n()
const {
  editingId,
  editingBase64,
  onEditApply,
  layout,
  cells,
  canReorder,
  dragId,
  dropIndex,
  dragover,
  onDragEnd,
  onTileDragStart,
  onTileDragOver,
  onTileDragLeave,
  onTileDrop,
  onImageLoad,
  openEditor,
  onAddDragOver,
  onChange,
  onDrop,
} = useImageLayout(props, emit)
</script>
