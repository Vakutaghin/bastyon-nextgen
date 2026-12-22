<template>
  <div data-testid="library-list">
    <SC_Actions v-if="posts.length">
      <template v-if="queueItems.length">
        <Button type="primary" :disabled="preparing" @click="playAllFrom(false)">
          <template #icon><PlayIcon /></template>
          {{ t('media.playAll') }}
        </Button>
        <Button :disabled="preparing" @click="playAllFrom(true)">
          <template #icon><ShuffleIcon /></template>
          {{ t('media.shuffle') }}
        </Button>
      </template>
      <OfflineDownloadAllButton
        v-if="kind !== 'posts'"
        :posts="posts"
        :resolve="all"
        :complete="!hasMore"
      />
      <SC_Count v-if="!filtered">{{ t('library.count', { n: ids.length }, ids.length) }}</SC_Count>
    </SC_Actions>

    <SC_Private><LockOutlined /> {{ t('library.privateNote') }}</SC_Private>

    <VideoGrid
      v-if="kind === 'video'"
      :posts="posts"
      :info="info"
      :loading="loading"
      :error="error"
      :has-more="hasMore"
      :empty-text="emptyText"
      :source="source"
      playable
      @more="loadMore"
      @retry="retry"
    />
    <MediaPostList
      v-else-if="kind === 'posts'"
      :posts="posts"
      :loading="loading"
      :error="error"
      :has-more="hasMore"
      :empty-text="emptyText"
      @more="loadMore"
      @retry="retry"
    />
    <template v-else>
      <TrackList :posts="posts" :info="info" :source="source" />
      <MediaFeedStatus
        :loading="loading"
        :error="error"
        :has-more="hasMore"
        :empty="!loading && !error && !posts.length"
        :empty-text="emptyText"
        @more="loadMore"
        @retry="retry"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
// Личный список: видит только владелец, хранится в данных аккаунта сервера
// чатов. Видео — сеткой, аудио — треками, публикации — карточками, как лента;
// «Воспроизвести все», «Перемешать» и «Скачать всё» — и то, что ещё не
// показано. «Избранное» в разделе — только записи его типа.

import { useI18n } from 'vue-i18n'
import Button from '@/components/button'
import { LockOutlined, PlayIcon, ShuffleIcon } from '@/components/icons'
import VideoGrid from '../video-grid/video-grid.vue'
import TrackList from '../track-list/track-list.vue'
import MediaFeedStatus from '../media-feed-status/media-feed-status.vue'
import MediaPostList from '../media-post-list/media-post-list.vue'
import OfflineDownloadAllButton from '@/b-components/offline-video/offline-download-all-button.vue'
import { SC_Actions, SC_Count, SC_Private } from './library-list-view.styled'

import { useLibraryView } from '@/features/media/use-library-view'
import type { LibraryKind } from '@/services/media-library/media-library-doc'
const { t } = useI18n()
const props = defineProps<{ listId: string; kind: LibraryKind }>()
const {
  ids,
  posts,
  info,
  loading,
  error,
  hasMore,
  filtered,
  loadMore,
  retry,
  all,
  source,
  emptyText,
  queueItems,
  preparing,
  playAllFrom,
} = useLibraryView(props)
</script>
