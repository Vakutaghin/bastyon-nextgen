<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import VueEasyLightbox from 'vue-easy-lightbox'
import {
  ArrowLeft,
  ArrowRight,
  Download,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Maximize,
  X,
} from '@lucide/vue'
import { bastyonImageName, downloadMedia } from '@/helpers/common/download-media'
import { layerRoot } from '@/services/layers/layer-root'
import { useDialog } from '../overlays/use-dialog'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Gallery } from './styled'

const props = defineProps<{ images: string[]; start: number }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const target = layerRoot()
const { setBackdrop, setDialog } = useDialog(
  () => true,
  () => emit('close')
)
const index = ref(props.start)
const src = computed(() => props.images[index.value])
const busy = ref(false)
const failed = ref(false)
watch(src, () => {
  failed.value = false
})
function change(_previous: number, next: number) {
  index.value = next
}
async function save() {
  const url = src.value
  if (!url || busy.value) return
  busy.value = true
  failed.value = false
  try {
    const result = await downloadMedia(url, bastyonImageName())
    failed.value = src.value === url && result === 'failed'
  } catch {
    failed.value = src.value === url
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <Teleport :to="target">
    <SC_Gallery :ref="setBackdrop">
      <div
        :ref="setDialog"
        role="dialog"
        aria-modal="true"
        :aria-label="t('postCard.openImage')"
        tabindex="-1"
      >
        <VueEasyLightbox
          visible
          :imgs="images"
          :index="start"
          :scroll-disabled="false"
          esc-disabled
          loop
          @hide="emit('close')"
          @on-index-change="change"
        >
          <template #prev-btn="{ prev }">
            <OrbitButton
              v-if="images.length > 1"
              variant="soft"
              class="prev"
              :icon-label="t('media.previous')"
              @click="prev"
              ><ArrowLeft :size="20"
            /></OrbitButton>
          </template>
          <template #next-btn="{ next }">
            <OrbitButton
              v-if="images.length > 1"
              variant="soft"
              class="next"
              :icon-label="t('media.next')"
              @click="next"
              ><ArrowRight :size="20"
            /></OrbitButton>
          </template>
          <template #close-btn>
            <header>
              <span role="status">{{ index + 1 }} / {{ images.length }}</span>
              <OrbitButton variant="soft" :icon-label="t('common.close')" @click="emit('close')"
                ><X :size="20"
              /></OrbitButton>
            </header>
          </template>
          <template #onerror
            ><strong role="alert">{{ t('videoCover.imageFailed') }}</strong></template
          >
          <template #toolbar="{ toolbarMethods: tools }">
            <div class="gallery-actions">
              <small v-if="failed" role="alert">{{ t('postCard.downloadImageFailed') }}</small>
              <footer>
                <OrbitButton
                  variant="ghost"
                  :icon-label="t('explorerNetwork.zoomOut')"
                  @click="tools.zoomOut()"
                  ><ZoomOut :size="19"
                /></OrbitButton>
                <OrbitButton
                  variant="ghost"
                  :icon-label="t('explorerNetwork.zoomIn')"
                  @click="tools.zoomIn()"
                  ><ZoomIn :size="19"
                /></OrbitButton>
                <OrbitButton
                  variant="ghost"
                  :icon-label="t('explorerNetwork.fit')"
                  @click="tools.resize()"
                  ><Maximize :size="19"
                /></OrbitButton>
                <OrbitButton
                  variant="ghost"
                  :icon-label="t('imageEditor.rotateRight')"
                  @click="tools.rotateRight()"
                  ><RotateCw :size="19"
                /></OrbitButton>
                <OrbitButton :busy="busy" :icon-label="t('postCard.downloadImage')" @click="save"
                  ><Download :size="19"
                /></OrbitButton>
              </footer>
            </div>
          </template>
        </VueEasyLightbox>
      </div>
    </SC_Gallery>
  </Teleport>
</template>
