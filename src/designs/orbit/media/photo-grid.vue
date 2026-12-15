<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { focusPhoto } from './gallery-trigger'
import Gallery from './gallery.vue'
import { SC_Grid } from './styled'
const props = defineProps<{ images: string[]; cover?: boolean }>()
const emit = defineEmits<{ read: [] }>()
const { t } = useI18n()
const index = ref<number>()
watch(
  () => props.images,
  () => {
    index.value = undefined
  }
)
function show(event: MouseEvent, i: number) {
  focusPhoto(event)
  if (props.cover) emit('read')
  else index.value = i
}
</script>
<template>
  <SC_Grid>
    <button
      v-for="(image, i) in images.slice(0, cover ? 1 : 4)"
      :key="image + i"
      type="button"
      :aria-label="
        cover
          ? t('postCard.readArticle')
          : t('postCard.openImage') + ' ' + (i + 1) + ' / ' + images.length
      "
      @click="show($event, i)"
    >
      <img :src="image" :alt="t('comments.imageAlt')" loading="lazy" referrerpolicy="no-referrer" />
      <span v-if="i === 3 && images.length > 4">+{{ images.length - 4 }}</span>
    </button>
  </SC_Grid>
  <Gallery v-if="index !== undefined" :images="images" :start="index" @close="index = undefined" />
</template>
