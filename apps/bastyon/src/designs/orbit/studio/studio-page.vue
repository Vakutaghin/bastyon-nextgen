<script setup lang="ts">
import UiSelect from '@/ui/select'
import { defineAsyncComponent, shallowRef } from 'vue'
import { LayoutGrid, List, LogIn, RefreshCw, Search, Upload, Gauge, CloudUpload } from '@lucide/vue'
import type { DialogOptions } from '@/services/dialog-types'
import type { AdaptedPost } from '@/types/adapted-post'
import { useStudio } from '@/features/media/studio/use-studio'
import OrbitShell from '../layout/orbit-shell.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import Confirmation from '../actions/confirmation.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import FeedCard from '../feed/feed-card.vue'
import PostDiscussion from '../post/post-discussion.vue'
import { useFeedPage } from '../feed/use-feed-page'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
import { SC_Create } from '../layout/panels.styled'
import UploadQueue from './upload-queue.vue'
import StudioItem from './studio-item.vue'
import { SC_Tools, SC_Videos } from './styled'
const StudioLimits = defineAsyncComponent(() => import('./studio-limits.vue'))
const StudioDetails = defineAsyncComponent(() => import('./studio-details.vue'))
const OrbitPlayer = defineAsyncComponent(() => import('../player/orbit-player.vue'))
const question = shallowRef<DialogOptions>()
const reading = shallowRef<AdaptedPost>()
const { state, command, dialog } = useFeedPage(true)
const {
  openPost,
  openingTxid,
  t,
  uploads,
  videos,
  loading,
  loaded,
  failedHosts,
  signedIn,
  load,
  isPublishing,
  search,
  filter,
  sort,
  view,
  setView,
  shown,
  resetFilters,
  summary,
  filterOptions,
  sortOptions,
  detailsVideo,
  detailsTab,
  playingVideo,
  limitsOpen,
  openDetails,
  onDetailsChanged,
  createPost,
  confirmRemove,
} = useStudio(
  (options) => (question.value = options),
  (post) => (reading.value = post)
)
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions>
      <SC_Create v-if="signedIn"
        ><OrbitButton
          :aria-label="t('videoStudio.upload')"
          :title="t('videoStudio.upload')"
          @click="uploads.openDialog()"
          ><Upload :size="19" /><span>{{ t('videoStudio.upload') }}</span></OrbitButton
        ></SC_Create
      >
    </template>
    <SC_Stream>
      <UploadQueue v-if="signedIn" />
      <SC_Tools>
        <div class="bar">
          <strong v-if="signedIn && videos.length">{{ summary }}</strong>
          <OrbitButton variant="soft" @click="limitsOpen = true"
            ><Gauge :size="18" />{{ t('mediaStudio.limits.button') }}</OrbitButton
          >
          <OrbitButton
            v-if="uploads.jobs.length && signedIn && uploads.panelHidden"
            variant="soft"
            @click="uploads.showPanel()"
            ><CloudUpload :size="18" />{{ t('videoStudio.panelTitle') }} ({{
              uploads.jobs.length
            }})</OrbitButton
          >
          <OrbitButton
            v-if="signedIn"
            variant="ghost"
            :icon-label="t('videoStudio.refresh')"
            :title="t('videoStudio.refresh')"
            :busy="loading"
            @click="load"
            ><RefreshCw v-if="!loading" :size="18"
          /></OrbitButton>
        </div>
        <div v-if="signedIn && videos.length" class="filters">
          <OrbitField
            v-model="search"
            type="search"
            hide-label
            :label="t('mediaStudio.search')"
            :placeholder="t('mediaStudio.search')"
            ><template #prefix><Search :size="18" /></template
          ></OrbitField>
          <UiSelect
            v-model:value="filter"
            :aria-label="t('mediaStudio.filterLabel')"
            :dropdown-match-select-width="false"
            :options="filterOptions"
          />
          <UiSelect
            v-model:value="sort"
            :aria-label="t('mediaStudio.sortLabel')"
            :dropdown-match-select-width="false"
            :options="sortOptions"
          />
          <div role="group" :aria-label="t('mediaStudio.viewLabel')">
            <OrbitButton
              v-for="mode in ['grid', 'list'] as const"
              :key="mode"
              :aria-pressed="mode === view"
              :variant="mode === view ? 'primary' : 'ghost'"
              :icon-label="t(mode === 'grid' ? 'mediaStudio.viewGrid' : 'mediaStudio.viewList')"
              @click="setView(mode)"
              ><component :is="mode === 'grid' ? LayoutGrid : List" :size="18"
            /></OrbitButton>
          </div>
        </div>
      </SC_Tools>
      <SC_Notice v-if="!signedIn"
        >{{ t('videoStudio.signIn')
        }}<OrbitButton @click="command('signIn')"
          ><LogIn :size="18" />{{ t('videoStudio.signInButton') }}</OrbitButton
        ></SC_Notice
      >
      <template v-else>
        <OrbitSkeleton v-if="loading && !videos.length" />
        <SC_Notice v-else-if="loaded && !videos.length && failedHosts.length" role="alert"
          >{{ t('videoStudio.listFailed')
          }}<OrbitButton variant="soft" @click="load">{{
            t('videoStudio.retry')
          }}</OrbitButton></SC_Notice
        >
        <SC_Notice v-else-if="loaded && !videos.length">{{ t('videoStudio.empty') }}</SC_Notice>
        <SC_Notice v-else-if="videos.length && !shown.length"
          >{{ t('mediaStudio.nothingFound')
          }}<OrbitButton variant="soft" @click="resetFilters">{{
            t('mediaStudio.resetFilters')
          }}</OrbitButton></SC_Notice
        >
        <small v-if="loading && videos.length" role="status">{{
          t('videoStudio.loadingMore')
        }}</small>
        <SC_Videos v-if="shown.length" :class="view">
          <StudioItem
            v-for="video in shown"
            :key="video.pointer"
            :video="video"
            :publishing="isPublishing(video)"
            :opening-txid="openingTxid"
            @play="playingVideo = video"
            @details="openDetails(video, $event)"
            @open-post="openPost"
            @create-post="createPost(video)"
            @remove="confirmRemove(video)"
          />
        </SC_Videos>
      </template>
    </SC_Stream>
    <StudioLimits v-if="limitsOpen" @close="limitsOpen = false" />
    <StudioDetails
      v-if="detailsVideo"
      :key="detailsVideo.pointer"
      :video="detailsVideo"
      :initial-tab="detailsTab"
      :publishing="isPublishing(detailsVideo)"
      @changed="onDetailsChanged"
      @close="detailsVideo = null"
      @play="playingVideo = detailsVideo"
      @open-post="openPost"
      @create-post="createPost(detailsVideo!)"
      @remove="confirmRemove(detailsVideo!)"
    />
    <OrbitDialog
      v-if="playingVideo"
      :open="true"
      placement="reader"
      :title="playingVideo.name"
      @update:open="playingVideo = null"
    >
      <OrbitPlayer
        :key="playingVideo.pointer"
        data-testid="studio-player"
        :video-url="playingVideo.pointer"
        autoplay
        :is-audio="playingVideo.isAudio"
        :title="playingVideo.name"
      />
    </OrbitDialog>
    <OrbitDialog
      v-if="reading"
      :open="true"
      placement="reader"
      :title="t('routes.post')"
      @update:open="reading = undefined"
    >
      <FeedCard :post="reading" full @filter="reading = undefined"
        ><PostDiscussion :post="reading"
      /></FeedCard>
    </OrbitDialog>
    <Confirmation v-if="question" :question="question" @close="question = undefined" />
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
