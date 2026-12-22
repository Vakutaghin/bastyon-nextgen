<template>
  <SC_Backdrop v-if="open" @click.self="emit('close')">
    <SC_Dialog>
      <SC_Stage>
        <SC_StageInner ref="stageRef">
          <SC_StageImg :src="working" :css-filter="filterCss" alt="" draggable="false" />
          <SC_CropBox v-if="cropEnabled" ref="cropBoxRef" @pointerdown.stop="startMove">
            <SC_CropHandle @pointerdown.stop="startResize" />
          </SC_CropBox>
        </SC_StageInner>
      </SC_Stage>

      <SC_Toolbar>
        <SC_ToolBtn type="button" @click="rotate(-90)">
          <RotateLeftOutlined /> {{ t('imageEditor.rotateLeft') }}
        </SC_ToolBtn>
        <SC_ToolBtn type="button" @click="rotate(90)">
          <RotateRightOutlined /> {{ t('imageEditor.rotateRight') }}
        </SC_ToolBtn>
        <SC_ToolBtn type="button" :active="cropEnabled" @click="toggleCrop">
          <ExpandOutlined /> {{ t('imageEditor.crop') }}
        </SC_ToolBtn>
      </SC_Toolbar>

      <SC_FilterRow>
        <SC_FilterChip
          v-for="preset in FILTER_PRESETS"
          :key="preset.key"
          type="button"
          :active="filterCss === preset.css"
          @click="filterCss = preset.css"
        >
          {{ t(preset.labelKey) }}
        </SC_FilterChip>
      </SC_FilterRow>

      <SC_Actions>
        <SC_ActionBtn type="button" @click="emit('close')">{{
          t('imageEditor.cancel')
        }}</SC_ActionBtn>
        <SC_ActionBtn type="button" :primary="true" :disabled="busy" @click="apply">
          {{ t('imageEditor.apply') }}
        </SC_ActionBtn>
      </SC_Actions>
    </SC_Dialog>
  </SC_Backdrop>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RotateLeftOutlined, RotateRightOutlined, ExpandOutlined } from '@/components/icons'
import {
  SC_Backdrop,
  SC_Dialog,
  SC_Stage,
  SC_StageInner,
  SC_StageImg,
  SC_CropBox,
  SC_CropHandle,
  SC_Toolbar,
  SC_ToolBtn,
  SC_FilterRow,
  SC_FilterChip,
  SC_Actions,
  SC_ActionBtn,
} from './image-editor-modal.styled'
import { FILTER_PRESETS } from '@/features/posts/composer/image-transform'
import {
  useImageEditor,
  type ImageEditorProps,
  type ImageEditorEvents,
} from '@/features/posts/composer/use-image-editor'

const props = defineProps<ImageEditorProps>()
const emit = defineEmits<ImageEditorEvents>()
const { t } = useI18n()
const { working, filterCss, cropEnabled, busy, toggleCrop, rotate, startMove, startResize, apply } =
  useImageEditor(props, emit)
</script>
