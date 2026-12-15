<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { computed, ref, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import { RotateCw, Pencil, Trash2, ArrowLeft, ArrowRight, CircleHelp } from '@lucide/vue'
import {
  useImageLayout,
  type ImageLayoutProps,
  type ImageLayoutEvents,
} from '@/features/posts/composer/use-image-layout'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Photos, SC_Photo } from './media.styled'
const ImageEditor = defineAsyncComponent(() => import('./image-editor.vue'))
const props = defineProps<ImageLayoutProps>()
const emit = defineEmits<ImageLayoutEvents>()
const { t } = useI18n()
const { mediaBlocked } = useTorMedia()
const {
  cells,
  layout,
  canReorder,
  dragId,
  dropIndex,
  onTileDragStart,
  onTileDragOver,
  onTileDragLeave,
  onTileDrop,
  onDragEnd,
  onImageLoad,
  editingId,
  editingBase64,
  onEditApply,
  openEditor,
} = useImageLayout(props, emit)
const selected = ref('')
const index = computed(() =>
  Math.max(
    0,
    props.images.findIndex((img) => img.id === selected.value)
  )
)
const current = computed(() => props.images[index.value])
function url(src: string) {
  if (src.startsWith('data:image/')) return src
  return mediaBlocked.value ? null : safeHttpImageUrl(src)
}
function move(to: number) {
  if (!current.value) return
  selected.value = current.value.id
  emit('move', selected.value, to)
}
</script>
<template>
  <div class="box" v-if="current">
    <SC_Photos :height-ratio="layout.height || 1">
      <SC_Photo
        v-for="({ tile, img }, i) in cells"
        type="button"
        :key="img.id"
        :tile="tile"
        :height-ratio="layout.height || 1"
        :data-target="dropIndex === i"
        :data-moving="dragId === img.id"
        :aria-pressed="i === index"
        :disabled="disabled"
        :draggable="canReorder"
        @click="selected = img.id"
        @dragstart="onTileDragStart($event, img.id)"
        @dragover="onTileDragOver($event, i)"
        @dragleave="onTileDragLeave(i)"
        @drop="onTileDrop($event, i)"
        @dragend="onDragEnd"
      >
        <img
          v-if="url(img.base64)"
          :src="url(img.base64)!"
          draggable="false"
          :alt="t('postComposer.imageAlt')"
          referrerpolicy="no-referrer"
          @load="onImageLoad($event, img)"
        />
        <span>{{ i + 1 }}</span></SC_Photo
      >
    </SC_Photos>
    <div class="row tools">
      <template v-if="images.length > 1">
        <OrbitButton
          v-for="step in [-1, 1]"
          :key="step"
          variant="ghost"
          :disabled="disabled || !images[index + step]"
          :icon-label="t('collections.editor.move', { n: index + 1 }) + ' -> ' + (index + step + 1)"
          @click="move(index + step)"
          ><ArrowLeft v-if="step < 0" :size="18" /><ArrowRight v-else :size="18"
        /></OrbitButton>
      </template>
      <OrbitButton
        variant="soft"
        :disabled="disabled || !url(current.base64)"
        :icon-label="t('postComposer.rotateImage')"
        @click="emit('rotate', current.id)"
        ><RotateCw :size="18"
      /></OrbitButton>
      <OrbitButton
        variant="soft"
        :disabled="disabled || !url(current.base64)"
        :icon-label="t('postComposer.editImage')"
        @click="openEditor(current)"
        ><Pencil :size="18"
      /></OrbitButton>
      <OrbitButton
        variant="ghost"
        :disabled="disabled"
        :icon-label="t('postComposer.removeImage')"
        @click="emit('remove', current.id)"
        ><Trash2 :size="18"
      /></OrbitButton>
      <TopicLink class="help" topic="post-images#layout" :aria-label="t('help.contextLink')"
        ><CircleHelp :size="17"
      /></TopicLink>
    </div>
    <small>{{
      t(canReorder ? 'postComposer.imagesLayoutHintReorder' : 'postComposer.imagesLayoutHint')
    }}</small>
    <ImageEditor
      v-if="editingId"
      open
      :image="editingBase64"
      @close="editingId = null"
      @apply="onEditApply"
    />
  </div>
</template>
