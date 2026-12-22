<template>
  <!-- «Загрузки» в шапке: что качается сейчас и история скачанного. Значок
       остаётся, пока скачанное есть, — как история загрузок браузера. -->
  <Dropdown v-if="visible" v-model:open="open" :trigger="['click']" placement="bottomRight">
    <SC_DownloadsButton
      v-key-activate="{ popup: true }"
      role="button"
      tabindex="0"
      aria-haspopup="true"
      :aria-expanded="open ? 'true' : 'false'"
      data-testid="header-downloads"
      :aria-label="label"
      :title="label"
      :class="{ active: activeCount > 0 }"
    >
      <OfflineRing v-if="activeCount > 0" :value="overall" />
      <DownloadOutlined v-else />
      <SC_DownloadsCount v-if="activeCount > 0">{{ activeCount }}</SC_DownloadsCount>
    </SC_DownloadsButton>

    <template #overlay>
      <SC_DownloadsMenu data-testid="header-downloads-menu" @click.stop @mousedown.stop>
        <SC_DownloadsHead>
          <DownloadOutlined />
          <SC_DownloadsTitle>{{ t('offlineVideo.downloadsTitle') }}</SC_DownloadsTitle>
          <HelpLink topic="offline-video#where" />
        </SC_DownloadsHead>

        <SC_DownloadsList role="list">
          <SC_DownloadRow
            v-for="item in shown"
            :key="item.id"
            role="listitem"
            data-testid="header-download"
            :data-status="item.state.status"
          >
            <SC_DownloadKind>
              <SoundOutlined v-if="item.meta.kind === 'audio'" />
              <PlayCircleOutlined v-else />
            </SC_DownloadKind>
            <SC_DownloadInfo>
              <SC_DownloadName>{{ item.meta.title || t('media.untitled') }}</SC_DownloadName>
              <SC_DownloadStatus>{{ statusOf(item) }}</SC_DownloadStatus>
              <SC_DownloadProgress
                v-if="isActive(item)"
                :value="receivedOf(item)"
                :max="totalOf(item) || 1"
              />
            </SC_DownloadInfo>
            <SC_DownloadActions>
              <SC_IconButton
                v-if="isActive(item)"
                type="button"
                :aria-label="t('offlineVideo.pause')"
                :title="t('offlineVideo.pause')"
                @click="store.pause(item.id)"
              >
                <PauseCircleOutlined />
              </SC_IconButton>
              <SC_IconButton
                v-else-if="item.state.status === 'paused' || item.state.status === 'failed'"
                type="button"
                :aria-label="t('offlineVideo.resume')"
                :title="t('offlineVideo.resume')"
                @click="store.resume(item.id)"
              >
                <ReloadOutlined />
              </SC_IconButton>
              <template v-else-if="item.state.status === 'done'">
                <SC_IconButton
                  type="button"
                  data-testid="header-download-play"
                  :aria-label="t('offlineVideo.play')"
                  :title="t('offlineVideo.play')"
                  @click="play(item)"
                >
                  <PlayIcon />
                </SC_IconButton>
                <SC_IconButton
                  type="button"
                  data-testid="header-download-save"
                  :disabled="saving === item.id"
                  :aria-label="t('offlineVideo.saveFile')"
                  :title="t('offlineVideo.saveFile')"
                  @click="save(item)"
                >
                  <LoadingOutlined v-if="saving === item.id" spin />
                  <SaveOutlined v-else />
                </SC_IconButton>
              </template>
            </SC_DownloadActions>
          </SC_DownloadRow>
        </SC_DownloadsList>

        <SC_DownloadsWhere>{{ t('offlineVideo.downloadsWhere') }}</SC_DownloadsWhere>
        <SC_FooterLink type="button" data-testid="header-downloads-all" @click="openAll">
          {{ t('offlineVideo.downloadsAll', { n: store.mine.length }, store.mine.length) }}
        </SC_FooterLink>
      </SC_DownloadsMenu>
    </template>
  </Dropdown>
</template>

<script setup lang="ts">
import Dropdown from '@/components/dropdown'
import {
  DownloadOutlined,
  LoadingOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlayIcon,
  ReloadOutlined,
  SaveOutlined,
  SoundOutlined,
} from '@/components/icons'
import HelpLink from '@/b-components/help/help-link.vue'
import OfflineRing from '@/b-components/offline-video/offline-ring.vue'
import { vKeyActivate } from '@/helpers/a11y/key-activate'
import {
  SC_DownloadActions,
  SC_DownloadInfo,
  SC_DownloadKind,
  SC_DownloadName,
  SC_DownloadProgress,
  SC_DownloadRow,
  SC_DownloadStatus,
  SC_DownloadsButton,
  SC_DownloadsCount,
  SC_DownloadsHead,
  SC_DownloadsList,
  SC_DownloadsMenu,
  SC_DownloadsTitle,
  SC_DownloadsWhere,
  SC_FooterLink,
  SC_IconButton,
} from './styled'

import { useDownloadCenter } from '@/features/media/offline/use-download-center'
const {
  t,
  store,
  saving,
  save,
  open,
  isActive,
  visible,
  activeCount,
  shown,
  receivedOf,
  totalOf,
  overall,
  statusOf,
  label,
  play,
  openAll,
} = useDownloadCenter()
</script>
