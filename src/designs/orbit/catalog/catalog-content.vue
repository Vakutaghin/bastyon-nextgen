<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { LayoutGrid, Rows3, ListMusic, Search, X } from '@lucide/vue'
import { SORTS } from '@/features/media/use-media-section'
import { AUDIO_RUBRICS } from '@/services/media/audio-rubrics'
import type { MediaType } from '@/services/media/media-post'
import { FAVORITES, WATCH_LATER } from '@/services/media-library/media-library-doc'
import OfflineBanner from '../downloads/offline-banner.vue'
import DownloadsList from '../downloads/downloads-list.vue'
import CollectionShelf from '../collections/collection-shelf.vue'
import LibraryView from '../collections/library-view.vue'
import MediaResults from './media-results.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import { SC_Stream } from '../feed/styled'
import { useCatalog } from './use-catalog'
import { SC_Toolbar } from './styled'
const props = defineProps<{ kind: MediaType }>()
defineEmits<{ login: []; filter: [] }>()
const { t } = useI18n()
const video = props.kind === 'video'
const prefix = props.kind + 'Section'
const {
  auth,
  tabs,
  tab,
  draft,
  submitSearch,
  clear,
  query,
  sort,
  rubric,
  view,
  emptyText,
  feedSource,
  feedVisible,
  shown,
  playable,
  info,
  loading,
  error,
  hasMore,
  loadMore,
  startList,
} = useCatalog(props.kind)
defineExpose({ playable, startList, feedVisible })
</script>
<template>
  <SC_Stream>
    <OfflineBanner :kind="kind" :current="tab === 'downloads' && !query" />
    <SC_Toolbar>
      <form role="search" @submit.prevent="submitSearch">
        <OrbitField
          v-model="draft"
          :label="t(prefix + '.searchPlaceholder')"
          hide-label
          :placeholder="t(prefix + '.searchPlaceholder')"
          :data-testid="kind + '-search'"
          maxlength="200"
          enterkeyhint="search"
          @keydown.esc="clear"
        >
          <template #suffix
            ><OrbitButton
              v-if="draft || query"
              variant="ghost"
              :icon-label="t('a11y.clear')"
              @click="clear"
              ><X :size="18" /></OrbitButton
          ></template>
        </OrbitField>
        <OrbitButton type="submit" :icon-label="t('search.title')"
          ><Search :size="19"
        /></OrbitButton>
      </form>
      <nav ref="catalogTabs" :aria-label="t(prefix + '.title')">
        <template v-for="item in tabs" :key="item.id">
          <button
            v-if="item.id !== 'home' && !auth.isUserAuthenticated"
            type="button"
            @click="$emit('login')"
          >
            {{ t(item.labelKey) }}
          </button>
          <router-link
            v-else
            :to="item.to"
            :aria-current="!query && tab === item.id ? 'page' : undefined"
            :class="{ selected: !query && tab === item.id }"
            >{{ t(item.labelKey) }}</router-link
          >
        </template>
      </nav>
      <div v-if="feedVisible" class="choices">
        <template v-if="query">
          <div class="result">
            {{ feedSource.title }}<small v-if="!video">{{ t('audioSection.searchNote') }}</small>
          </div>
        </template>
        <template v-else-if="tab === 'home'">
          <template v-if="video">
            <button
              v-for="key in SORTS"
              :key="key"
              type="button"
              :aria-pressed="sort === key"
              @click="sort = key"
            >
              {{ t('videoSection.sort.' + key) }}
            </button>
          </template>
          <template v-else>
            <button
              v-for="key in AUDIO_RUBRICS"
              :key="key"
              type="button"
              :aria-pressed="rubric === key"
              @click="rubric = key"
            >
              {{ t('audioSection.rubrics.' + key) }}
            </button>
          </template>
        </template>
        <div role="group" :aria-label="t('media.viewLabel')" data-testid="media-view-switch">
          <OrbitButton
            variant="ghost"
            :aria-pressed="view === 'media'"
            :title="t(video ? 'media.viewGrid' : 'media.viewTracks')"
            :icon-label="t(video ? 'media.viewGrid' : 'media.viewTracks')"
            @click="view = 'media'"
            ><component :is="video ? LayoutGrid : ListMusic" :size="19"
          /></OrbitButton>
          <OrbitButton
            variant="ghost"
            :aria-pressed="view === 'posts'"
            :title="t('media.viewPosts')"
            :icon-label="t('media.viewPosts')"
            @click="view = 'posts'"
            ><Rows3 :size="19"
          /></OrbitButton>
        </div>
      </div>
    </SC_Toolbar>

    <MediaResults
      v-if="feedVisible"
      :kind="view === 'posts' ? 'posts' : kind"
      :posts="shown"
      :info="info"
      :source="feedSource"
      :loading="loading"
      :error="error"
      :has-more="hasMore"
      :empty-text="emptyText"
      @login="$emit('login')"
      @filter="$emit('filter')"
      @more="loadMore()"
      @retry="loadMore()"
    />
    <DownloadsList v-else-if="tab === 'downloads'" :kind="kind" />
    <CollectionShelf v-else-if="tab === 'playlists'" :section="kind" />
    <LibraryView
      v-else-if="tab === 'favorites' || tab === 'later'"
      :key="tab"
      :kind="kind"
      :list-id="tab === 'favorites' ? FAVORITES : WATCH_LATER"
      @filter="$emit('filter')"
      @login="$emit('login')"
    />
  </SC_Stream>
</template>
