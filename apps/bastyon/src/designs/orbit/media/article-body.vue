<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTorMedia } from '@/composables/use-tor-media'
import { articleNodes } from './article-nodes'
import { SC_Article } from './article.styled'
import Gallery from './gallery.vue'
const props = defineProps<{ content: string; embed?: boolean }>()
const { t } = useI18n()
const { imageBlocked } = useTorMedia()
const index = ref<number>()
const article = computed(() =>
  articleNodes(props.content, {
    blocked: imageBlocked.value,
    embed: !!props.embed,
    label: t('postCard.openImage'),
    show: (i) => {
      index.value = i
    },
  })
)
watch(article, () => {
  index.value = undefined
})
const Blocks = () => article.value.nodes
</script>
<template>
  <SC_Article dir="auto" data-post-selection><Blocks /></SC_Article>
  <Gallery
    v-if="!imageBlocked && index !== undefined"
    :images="article.images"
    :start="index"
    @close="index = undefined"
  />
</template>
