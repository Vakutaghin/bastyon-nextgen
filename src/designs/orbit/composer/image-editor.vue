<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RotateCw, RotateCcw, Crop } from '@lucide/vue'
import {
  useImageEditor,
  type ImageEditorProps,
  type ImageEditorEvents,
} from '@/features/posts/composer/use-image-editor'
import { FILTER_PRESETS } from '@/features/posts/composer/image-transform'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Studio } from './media.styled'
const props = defineProps<ImageEditorProps>()
const emit = defineEmits<ImageEditorEvents>()
const { t } = useI18n()
const { working, filterCss, cropEnabled, busy, toggleCrop, rotate, startMove, startResize, apply } =
  useImageEditor(props, emit)
</script>
<template>
  <OrbitDialog
    :open="open"
    :persistent="busy"
    :title="t('postComposer.editImage')"
    @update:open="emit('close')"
  >
    <SC_Studio :preset="filterCss">
      <div ref="stageRef" class="stage">
        <img :src="working" alt="" draggable="false" referrerpolicy="no-referrer" />
        <div ref="cropBoxRef" class="crop" v-if="cropEnabled" @pointerdown.stop="startMove">
          <span @pointerdown.stop="startResize" />
        </div>
      </div>
      <div>
        <OrbitButton
          variant="ghost"
          :icon-label="t('imageEditor.rotateLeft')"
          :disabled="busy"
          @click="rotate(-90)"
          ><RotateCcw :size="19"
        /></OrbitButton>
        <OrbitButton
          variant="ghost"
          :icon-label="t('imageEditor.rotateRight')"
          :disabled="busy"
          @click="rotate(90)"
          ><RotateCw :size="19"
        /></OrbitButton>
        <OrbitButton
          :variant="cropEnabled ? 'primary' : 'soft'"
          :aria-pressed="cropEnabled"
          :disabled="busy"
          @click="toggleCrop"
          ><Crop :size="17" />{{ t('imageEditor.crop') }}</OrbitButton
        >
      </div>
      <div>
        <OrbitButton
          v-for="item in FILTER_PRESETS"
          :key="item.key"
          :variant="item.css === filterCss ? 'primary' : 'soft'"
          :aria-pressed="item.css === filterCss"
          :disabled="busy"
          @click="filterCss = item.css"
          >{{ t(item.labelKey) }}</OrbitButton
        >
      </div>
    </SC_Studio>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="busy" @click="emit('close')">{{
        t('imageEditor.cancel')
      }}</OrbitButton>
      <OrbitButton :busy="busy" @click="apply">{{ t('imageEditor.apply') }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
