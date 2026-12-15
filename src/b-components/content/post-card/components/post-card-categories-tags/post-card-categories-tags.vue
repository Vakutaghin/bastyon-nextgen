<template>
  <SC_PostCategoriesAndTags v-if="displayItems && displayItems.length">
    <template v-for="item in displayItems" :key="item.id || item.name">
      <SC_ClickableTag v-if="item.type === 'category'" @click.stop.prevent="handleTagClick(item)">
        {{ item.icon }} {{ item.name }}
      </SC_ClickableTag>
      <SC_ClickableTag v-else @click.stop.prevent="handleTagClick(item)">
        #{{ item.name }}
      </SC_ClickableTag>
    </template>
  </SC_PostCategoriesAndTags>
</template>

<script setup lang="ts">
import { SC_PostCategoriesAndTags, SC_ClickableTag } from './styled'
import { usePostTopics } from '@/features/feed/use-post-topics'
export interface PostCategoriesTagsPost {
  tags?: string[]
  language?: string
}

const props = defineProps<{ post: PostCategoriesTagsPost }>()
const { displayItems, handleTagClick } = usePostTopics(
  () => props.post.tags,
  () => props.post.language
)
</script>
