<template>
  <div data-testid="profile-media-tab">
    <SC_Block v-if="list.length || isOwn">
      <SC_BlockHead>
        <SC_BlockTitle>{{ t(`collections.profileTitle.${kind}`) }}</SC_BlockTitle>
        <SC_HeadActions v-if="isOwn">
          <router-link to="/collections" class="manage" data-testid="shelf-link">
            {{ t('shelf.manage') }}
          </router-link>
          <Button v-if="kind !== 'posts'" size="small" @click="create">
            <template #icon><PlusOutlined /></template>
            {{ t('collections.newPlaylist') }}
          </Button>
        </SC_HeadActions>
      </SC_BlockHead>
      <SC_CardsGrid v-if="list.length" :class="{ square: kind === 'audio' }">
        <CollectionCard v-for="c in list" :key="c.txid" :collection="c" />
      </SC_CardsGrid>
      <SC_Note v-else-if="status !== 'loading'">{{ t(`collections.noneYet.${kind}`) }}</SC_Note>
    </SC_Block>
    <SC_Note v-else-if="kind === 'posts' && status === 'ready'">{{
      t('collections.profileEmpty')
    }}</SC_Note>

    <template v-if="kind !== 'posts'">
      <SC_BlockTitle class="media-title">{{ t(`collections.profileMedia.${kind}`) }}</SC_BlockTitle>
      <template v-if="kind === 'video'">
        <SC_VideoTools data-testid="profile-video-tools">
          <InputSearch
            v-model:value="draft"
            :placeholder="t('profile.videos.searchPlaceholder')"
            :maxlength="200"
            allow-clear
            data-testid="profile-video-search"
            @search="submitSearch"
          />
          <SC_Note v-if="filters.query.value" class="results">{{
            t('profile.videos.results', { q: filters.query.value })
          }}</SC_Note>
          <SC_ToolsRow v-else>
            <SC_Chips role="group" :aria-label="t('profile.videos.orderLabel')">
              <SC_Chip
                v-for="option in AUTHOR_ORDERS"
                :key="option"
                type="button"
                :class="{ active: filters.order.value === option }"
                :aria-pressed="filters.order.value === option"
                :data-testid="`profile-video-order-${option}`"
                @click="filters.setOrder(option)"
              >
                {{ t(`profile.videos.order.${option}`) }}
              </SC_Chip>
            </SC_Chips>
            <div v-if="tagOptions.length > 2 || filters.tag.value" class="tag">
              <Select
                size="middle"
                :value="filters.tag.value"
                :options="tagOptions"
                :aria-label="t('profile.videos.tagLabel')"
                data-testid="profile-video-tag"
                @change="(value: unknown) => filters.setTag(String(value ?? ''))"
              />
            </div>
          </SC_ToolsRow>
        </SC_VideoTools>
        <VideoGrid
          :source="source"
          :posts="posts"
          :info="feed.info.value"
          :loading="feed.loading.value"
          :error="feed.error.value"
          :has-more="feed.hasMore.value"
          :empty-text="videoEmptyText"
          @more="feed.loadMore"
          @retry="feed.reload"
        />
        <SC_Note v-if="feed.capped.value" class="capped" data-testid="profile-video-capped">
          {{ t(`profile.videos.capped.${filters.order.value}`) }}
        </SC_Note>
      </template>
      <template v-else>
        <TrackList :posts="posts" :info="feed.info.value" :source="source" />
        <MediaFeedStatus
          :loading="feed.loading.value"
          :error="feed.error.value"
          :has-more="feed.hasMore.value"
          :empty="!feed.loading.value && !feed.error.value && !posts.length"
          :empty-text="t('collections.noMedia.audio')"
          @more="feed.loadMore"
          @retry="feed.reload"
        />
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useAuthorMedia, type AuthorMediaProps } from '@/features/profile/use-author-media'
import { AUTHOR_ORDERS } from '@/features/profile/use-profile-video-filters'
import { useI18n } from 'vue-i18n'
import Button from '@/components/button'
import { PlusOutlined } from '@/components/icons'
import CollectionCard from '@/b-components/media/collection-card/collection-card.vue'
import VideoGrid from '@/b-components/media/video-grid/video-grid.vue'
import TrackList from '@/b-components/media/track-list/track-list.vue'
import MediaFeedStatus from '@/b-components/media/media-feed-status/media-feed-status.vue'
import InputSearch from '@/components/input-search/input-search.vue'
import Select from '@/components/select'
import { SC_ToolsRow, SC_VideoTools } from './profile-media-tab.styled'
import {
  SC_Block,
  SC_BlockHead,
  SC_BlockTitle,
  SC_CardsGrid,
  SC_Chip,
  SC_Chips,
  SC_HeadActions,
  SC_Note,
} from '@/pages/media-section/media-section.styled'

const props = defineProps<AuthorMediaProps>()
const { t } = useI18n()
const {
  isOwn,
  list,
  status,
  create,
  filters,
  draft,
  submitSearch,
  tagOptions,
  videoEmptyText,
  feed,
  posts,
  source,
} = useAuthorMedia(props)
</script>
