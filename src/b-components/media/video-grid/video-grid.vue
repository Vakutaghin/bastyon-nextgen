<template>
  <div>
    <SC_Grid data-testid="video-grid">
      <VideoCard
        v-for="post in posts"
        :key="postId(post)"
        :post="post"
        :info="info.get(post.videoUrl ?? '')"
        :current="postId(post) === currentId"
        :playable="playable"
        @play="startList(post)"
      />
      <template v-if="loading && !posts.length">
        <SC_Skeleton v-for="i in 8" :key="`s${i}`" aria-hidden="true">
          <Skeleton width="100%" :height="0" class="thumb" />
          <Skeleton :width="180" :height="14" />
          <Skeleton :width="110" :height="12" />
        </SC_Skeleton>
      </template>
    </SC_Grid>
    <MediaFeedStatus
      :loading="loading && posts.length > 0"
      :error="error"
      :has-more="hasMore"
      :empty="!loading && !error && !posts.length"
      :empty-text="emptyText"
      @more="emit('more')"
      @retry="emit('retry')"
    />
  </div>
</template>

<script setup lang="ts">
// Сетка роликов с подгрузкой при прокрутке. `playable` — нажатие запускает
// очередь из всей сетки (плейлист, «Сохранённые»), иначе открывает окно поста
// с роликом.

import Skeleton from '@/components/skeleton/skeleton.vue'
import { useMediaList, type MediaList } from '@/features/media/use-media-list'
import { postId } from '@/services/media/media-post'
import VideoCard from '../video-card/video-card.vue'
import MediaFeedStatus from '../media-feed-status/media-feed-status.vue'
import { SC_Grid, SC_Skeleton } from './video-grid.styled'

const props = defineProps<
  MediaList & {
    loading: boolean
    error: boolean
    hasMore: boolean
    emptyText?: string
    playable?: boolean
  }
>()
const emit = defineEmits<{ more: []; retry: [] }>()
const { currentId, startList } = useMediaList(props)
</script>
