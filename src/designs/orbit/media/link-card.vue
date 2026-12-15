<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowUpRight, ZoomIn } from '@lucide/vue'
import { useElementRef } from '@/services/layers/trigger'
import { useLinkPreviewCard } from '@/features/posts/card/use-link-preview-card'
import { useTorMedia } from '@/composables/use-tor-media'
import { focusPhoto } from './gallery-trigger'
import Gallery from './gallery.vue'
import { SC_Preview } from './links.styled'
const props = defineProps<{ url: string; first: boolean; fallback: boolean }>()
const { t } = useI18n()
const { el, setRef } = useElementRef()
const { preview, loading } = useLinkPreviewCard(toRef(props, 'url'), el, props.first)
const { mediaBlocked } = useTorMedia()
const failed = ref(false)
const zoom = ref(false)
const host = computed(() => {
  try {
    return new URL(props.url).hostname.replace(/^www\./, '')
  } catch {
    return props.url
  }
})
const image = computed(() =>
  !mediaBlocked.value && !failed.value ? preview.value?.image : undefined
)
watch(image, () => {
  zoom.value = false
})
function show(event: MouseEvent) {
  focusPhoto(event)
  zoom.value = true
}
</script>
<template>
  <div :ref="setRef">
    <SC_Preview v-if="preview || (fallback && !loading)" data-testid="link-preview-card">
      <button v-if="image" type="button" :aria-label="t('linkPreview.openImage')" @click="show">
        <img
          :src="image"
          alt=""
          referrerpolicy="no-referrer"
          loading="lazy"
          @error="failed = true"
        /><ZoomIn :size="20" />
      </button>
      <a :href="url" target="_blank" rel="noopener noreferrer ugc" draggable="false">
        <small>{{ host }} <ArrowUpRight :size="16" /></small>
        <strong>{{ preview?.title || preview?.siteName || url }}</strong>
        <span v-if="preview?.description">{{ preview.description }}</span>
      </a>
    </SC_Preview>
    <Gallery v-if="image && zoom" :images="[image]" :start="0" @close="zoom = false" />
  </div>
</template>
