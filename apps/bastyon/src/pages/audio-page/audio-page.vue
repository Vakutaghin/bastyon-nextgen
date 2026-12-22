<template>
  <SC_SectionWork>
    <SC_SectionPage class="narrow">
      <SC_SectionHead>
        <SC_SectionTitle><HeadphonesIcon /> {{ t('audioSection.title') }}</SC_SectionTitle>
        <div class="search">
          <InputSearch
            v-model:value="draft"
            :placeholder="t('audioSection.searchPlaceholder')"
            :maxlength="200"
            allow-clear
            data-testid="audio-search"
            @search="submitSearch"
          />
        </div>
      </SC_SectionHead>

      <OfflineBanner kind="audio" />

      <SC_Tabs :aria-label="t('audioSection.title')">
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
          <SC_Note v-if="query">{{ t('audioSection.searchNote') }}</SC_Note>
          <SC_Chips v-else-if="tab === 'home'">
            <SC_Chip
              v-for="option in AUDIO_RUBRICS"
              :key="option"
              type="button"
              :class="{ active: rubric === option }"
              :aria-pressed="rubric === option"
              @click="rubric = option"
            >
              {{ t(`audioSection.rubrics.${option}`) }}
            </SC_Chip>
          </SC_Chips>
          <MediaViewSwitch v-model="view" kind="audio" class="view" />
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
        <template v-else>
          <TrackList :posts="playable" :info="feed.info.value" :source="feedSource" />
          <MediaFeedStatus
            :loading="feed.loading.value"
            :error="feed.error.value"
            :has-more="feed.hasMore.value"
            :empty="!feed.loading.value && !feed.error.value && !playable.length"
            :empty-text="emptyText"
            @more="feed.loadMore"
            @retry="feed.reload"
          />
        </template>
      </template>

      <LibraryListView v-else-if="tab === 'favorites'" :list-id="FAVORITES" kind="audio" />
      <MediaPlaylistsTab v-else-if="tab === 'playlists'" kind="audio" />
      <OfflineDownloadsList v-else-if="tab === 'downloads'" kind="audio" />
    </SC_SectionPage>
  </SC_SectionWork>
</template>

<script setup lang="ts">
// Раздел «Аудио», как музыка в ВК: рубрики по тегам, подписки, «Моя музыка»
// (личный список), плейлисты и альбомы, скачанное для прослушивания без сети,
// поиск. Треки играет мини-плеер внизу
// экрана — подряд, пока человек ходит по приложению. Ленту можно смотреть
// списком треков или постами, как главную; вид запоминается.

import { useI18n } from 'vue-i18n'
import { HeadphonesIcon } from '@/components/icons'
import InputSearch from '@/components/input-search/input-search.vue'
import TrackList from '@/b-components/media/track-list/track-list.vue'
import MediaFeedStatus from '@/b-components/media/media-feed-status/media-feed-status.vue'
import MediaPostList from '@/b-components/media/media-post-list/media-post-list.vue'
import MediaViewSwitch from '@/b-components/media/media-view-switch/media-view-switch.vue'
import LibraryListView from '@/b-components/media/library-list/library-list-view.vue'
import MediaPlaylistsTab from '@/b-components/media/media-playlists-tab/media-playlists-tab.vue'
import OfflineBanner from '@/b-components/offline-video/offline-banner.vue'
import OfflineDownloadsList from '@/b-components/offline-video/offline-downloads-list.vue'
import { FAVORITES } from '@/services/media-library/media-library-doc'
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

import { useMediaSection } from '@/features/media/use-media-section'
import { AUDIO_RUBRICS } from '@/services/media/audio-rubrics'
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
  rubric,
  feedSource,
} = useMediaSection('audio')
</script>
