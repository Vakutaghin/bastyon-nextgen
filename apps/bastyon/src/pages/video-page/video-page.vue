<template>
  <SC_SectionWork>
    <SC_SectionPage>
      <SC_SectionHead>
        <SC_SectionTitle><PlayCircleOutlined /> {{ t('videoSection.title') }}</SC_SectionTitle>
        <div class="search">
          <InputSearch
            v-model:value="draft"
            :placeholder="t('videoSection.searchPlaceholder')"
            :maxlength="200"
            allow-clear
            data-testid="video-search"
            @search="submitSearch"
          />
        </div>
      </SC_SectionHead>

      <OfflineBanner kind="video" />

      <SC_Tabs :aria-label="t('videoSection.title')">
        <router-link
          v-for="item in tabs"
          :key="item.id"
          :to="item.to"
          :class="{ active: !query && tab === item.id }"
          @click="onTabClick($event, item)"
        >
          {{ t(item.labelKey) }}
        </router-link>
      </SC_Tabs>

      <template v-if="feedVisible">
        <SC_FeedBar>
          <SC_Note v-if="query">{{ t('videoSection.searchResults', { q: query }) }}</SC_Note>
          <SC_Chips v-else-if="tab === 'home'">
            <SC_Chip
              v-for="option in SORTS"
              :key="option"
              type="button"
              :class="{ active: sort === option }"
              :aria-pressed="sort === option"
              @click="sort = option"
            >
              {{ t(`videoSection.sort.${option}`) }}
            </SC_Chip>
          </SC_Chips>
          <MediaViewSwitch v-model="view" kind="video" class="view" />
        </SC_FeedBar>
        <MediaPostList
          v-if="view === 'posts'"
          :posts="feed.posts.value"
          :loading="feed.loading.value"
          :error="feed.error.value"
          :has-more="feed.hasMore.value"
          :empty-text="emptyText"
          @more="feed.loadMore"
          @retry="feed.reload"
        />
        <VideoGrid
          v-else
          :posts="playable"
          :info="feed.info.value"
          :loading="feed.loading.value"
          :error="feed.error.value"
          :has-more="feed.hasMore.value"
          :empty-text="emptyText"
          @more="feed.loadMore"
          @retry="feed.reload"
        />
      </template>

      <MediaPlaylistsTab v-else-if="tab === 'playlists'" kind="video" />

      <LibraryListView v-else-if="tab === 'favorites'" :list-id="FAVORITES" kind="video" />
      <LibraryListView v-else-if="tab === 'later'" :list-id="WATCH_LATER" kind="video" />
      <OfflineDownloadsList v-else-if="tab === 'downloads'" kind="video" />
    </SC_SectionPage>
  </SC_SectionWork>
</template>

<script setup lang="ts">
// Раздел «Видео», как в ВК: свежее и лучшее, подписки, плейлисты, сохранённое,
// «Смотреть позже», скачанные для просмотра без сети, загруженные (кабинет
// «Мои видео») и поиск по роликам.
// Вкладка — в адресе (`/video/subscriptions`), поиск — в `?q=`. Ленту можно
// смотреть сеткой или постами, как главную; вид запоминается.

import { useI18n } from 'vue-i18n'
import { PlayCircleOutlined } from '@/components/icons'
import InputSearch from '@/components/input-search/input-search.vue'
import VideoGrid from '@/b-components/media/video-grid/video-grid.vue'
import MediaPostList from '@/b-components/media/media-post-list/media-post-list.vue'
import MediaViewSwitch from '@/b-components/media/media-view-switch/media-view-switch.vue'
import LibraryListView from '@/b-components/media/library-list/library-list-view.vue'
import MediaPlaylistsTab from '@/b-components/media/media-playlists-tab/media-playlists-tab.vue'
import OfflineBanner from '@/b-components/offline-video/offline-banner.vue'
import OfflineDownloadsList from '@/b-components/offline-video/offline-downloads-list.vue'
import { FAVORITES, WATCH_LATER } from '@/services/media-library/media-library-doc'
import {
  SC_Chip,
  SC_Chips,
  SC_FeedBar,
  SC_Note,
  SC_SectionHead,
  SC_SectionPage,
  SC_SectionTitle,
  SC_SectionWork,
  SC_Tabs,
} from '../media-section/media-section.styled'

import { useMediaSection, SORTS } from '@/features/media/use-media-section'
const { t } = useI18n()
const {
  tabs,
  tab,
  onTabClick,
  query,
  draft,
  submitSearch,
  playable,
  feedVisible,
  feed,
  view,
  emptyText,
  sort,
} = useMediaSection('video')
</script>
