<template>
  <!-- «Медиастудия» — как раздел «Контент» творческой студии YouTube: загрузка
       и свои ролики — из постов и на видеосерверах; плиткой или списком, с
       поиском, фильтром и порядком. Ролик открывается окном: сведения,
       обложка, статистика. -->
  <SC_MyVideosWork>
    <SC_MyVideosPage>
      <SC_Header>
        <SC_HeaderText>
          <SC_MyVideosTitle>{{ t('misc.myVideos') }}</SC_MyVideosTitle>
          <SC_Summary v-if="signedIn && videos.length">{{ summary }}</SC_Summary>
        </SC_HeaderText>
        <SC_HeaderActions>
          <Button
            v-if="signedIn && uploads.jobs.length && uploads.panelHidden"
            @click="uploads.showPanel()"
          >
            {{ t('videoStudio.panelTitle') }} ({{ uploads.jobs.length }})
          </Button>
          <Button
            v-if="signedIn"
            :loading="loading"
            :title="t('videoStudio.refresh')"
            :aria-label="t('videoStudio.refresh')"
            @click="load"
          >
            <template #icon><ReloadOutlined /></template>
          </Button>
          <Button @click="limitsOpen = true">
            <template #icon><InfoCircleOutlined /></template>
            {{ t('mediaStudio.limits.button') }}
          </Button>
          <Button type="primary" @click="uploads.openDialog()">
            <template #icon><UploadOutlined /></template>
            {{ t('videoStudio.upload') }}
          </Button>
        </SC_HeaderActions>
      </SC_Header>

      <SC_Note v-if="!signedIn">
        {{ t('videoStudio.signIn') }}
        <Button type="link" @click="modalStore.openAuthModal('login')">
          {{ t('videoStudio.signInButton') }}
        </Button>
      </SC_Note>

      <SC_Section v-else>
        <SC_Toolbar v-if="videos.length">
          <SC_Search>
            <Input
              v-model:value="search"
              allow-clear
              :placeholder="t('mediaStudio.search')"
              :aria-label="t('mediaStudio.search')"
            >
              <template #prefix><SearchOutlined /></template>
            </Input>
          </SC_Search>
          <Select
            v-model:value="filter"
            size="middle"
            :options="filterOptions"
            :aria-label="t('mediaStudio.filterLabel')"
            :dropdown-match-select-width="false"
          />
          <Select
            v-model:value="sort"
            size="middle"
            :options="sortOptions"
            :aria-label="t('mediaStudio.sortLabel')"
            :dropdown-match-select-width="false"
          />
          <SC_ViewSwitch role="group" :aria-label="t('mediaStudio.viewLabel')">
            <button
              v-for="option in viewOptions"
              :key="option.key"
              type="button"
              :class="{ active: view === option.key }"
              :aria-pressed="view === option.key"
              :aria-label="option.label"
              :title="option.label"
              @click="setView(option.key)"
            >
              <component :is="option.icon" />
            </button>
          </SC_ViewSwitch>
        </SC_Toolbar>

        <!-- Видеосерверы отвечают кто за секунду, кто за минуту: что пришло, уже
             в списке, а пока ждём остальных — строка загрузки. -->
        <SC_Loading v-if="loading && videos.length" role="status" data-testid="studio-loading">
          <Spin size="small" />
          {{ t('videoStudio.loadingMore') }}
        </SC_Loading>
        <Spin v-if="loading && !videos.length" />
        <SC_Note v-else-if="loaded && !videos.length && failedHosts.length" role="alert">
          {{ t('videoStudio.listFailed') }}
          <Button type="link" @click="load">{{ t('videoStudio.retry') }}</Button>
        </SC_Note>
        <SC_Note v-else-if="loaded && !videos.length">
          {{ t('videoStudio.empty') }}
        </SC_Note>
        <SC_Note v-else-if="videos.length && !shown.length">
          {{ t('mediaStudio.nothingFound') }}
          <Button type="link" @click="resetFilters">{{ t('mediaStudio.resetFilters') }}</Button>
        </SC_Note>

        <template v-if="shown.length">
          <SC_ListHead v-if="view === 'list'" aria-hidden="true">
            <span class="video">{{ t('mediaStudio.columnVideo') }}</span>
            <span>{{ t('mediaStudio.columnStatus') }}</span>
            <span>{{ t('mediaStudio.columnDate') }}</span>
            <span class="views">{{ t('mediaStudio.columnViews') }}</span>
          </SC_ListHead>
          <SC_Videos :class="view">
            <StudioVideoItem
              v-for="video in shown"
              :key="video.pointer"
              :video="video"
              :layout="view"
              :publishing="isPublishing(video)"
              :opening-txid="openingTxid"
              @details="(tab) => openDetails(video, tab)"
              @play="playingVideo = video"
              @open-post="openPost"
              @create-post="createPost(video)"
              @remove="confirmRemove(video)"
            />
          </SC_Videos>
        </template>
      </SC_Section>
    </SC_MyVideosPage>

    <VideoDetailsModal
      v-if="detailsVideo"
      :key="detailsVideo.pointer"
      :video="detailsVideo"
      :initial-tab="detailsTab"
      :publishing="isPublishing(detailsVideo)"
      @close="detailsVideo = null"
      @changed="onDetailsChanged"
      @play="playingVideo = detailsVideo"
      @open-post="openPost"
      @create-post="createPost(detailsVideo!)"
      @remove="confirmRemove(detailsVideo!)"
    />

    <UploadLimitsModal v-if="limitsOpen" @close="limitsOpen = false" />

    <StudioPlayerModal
      v-if="playingVideo"
      :key="playingVideo.pointer"
      :video="playingVideo"
      @close="playingVideo = null"
    />
  </SC_MyVideosWork>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Modal from '@/components/modal'
import Select from '@/components/select'
import Input from '@/components/input'
import Spin from '@/components/spin'
import Button from '@/components/button'
import {
  AppstoreOutlined,
  InfoCircleOutlined,
  ListViewIcon,
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@/components/icons'

import { useModalStore } from '@/stores/modal-store'

import StudioVideoItem from './studio-video-item.vue'

import VideoDetailsModal from './video-details/video-details-modal.vue'
import StudioPlayerModal from './studio-player-modal.vue'
import UploadLimitsModal from './upload-limits-modal.vue'
import {
  SC_MyVideosWork,
  SC_MyVideosPage,
  SC_Header,
  SC_HeaderText,
  SC_HeaderActions,
  SC_MyVideosTitle,
  SC_Summary,
  SC_Section,
  SC_Note,
  SC_Loading,
  SC_Toolbar,
  SC_Search,
  SC_ViewSwitch,
  SC_ListHead,
  SC_Videos,
} from './my-videos-page.styled'

import { useStudio } from '@/features/media/studio/use-studio'
const modalStore = useModalStore()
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
  (options) => Modal.confirm(options),
  (post) => modalStore.openPostModal(post as never)
)
const viewOptions = computed(() => [
  { key: 'grid' as const, label: t('mediaStudio.viewGrid'), icon: AppstoreOutlined },
  { key: 'list' as const, label: t('mediaStudio.viewList'), icon: ListViewIcon },
])
</script>
