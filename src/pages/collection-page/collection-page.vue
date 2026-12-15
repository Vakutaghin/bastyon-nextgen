<template>
  <SC_SectionWork>
    <SC_SectionPage :class="{ narrow: kind !== 'video' }">
      <SC_Status v-if="loading && !collection" role="status">{{
        t('collections.loading')
      }}</SC_Status>
      <SC_Status v-else-if="!collection" role="alert">
        {{ failed ? t('collections.loadFailed') : t('collections.notFound') }}
      </SC_Status>

      <template v-else>
        <SC_Header :class="{ square: kind === 'audio' }">
          <SC_HeaderCover>
            <img v-if="coverSrc" :src="coverSrc" alt="" @error="onCoverError" />
            <SC_CoverIcon v-else>
              <AudioPlaylistIcon v-if="kind === 'audio'" />
              <VideoPlaylistIcon v-else-if="kind === 'video'" />
              <CollectionIcon v-else />
            </SC_CoverIcon>
          </SC_HeaderCover>
          <SC_HeaderInfo>
            <SC_Kind>
              {{ t(`collections.kinds.${kind}`) }}
              <span class="visibility" :title="t('lists.visibilityHint.public')">
                <GlobalOutlined /> {{ t('lists.visibility.public') }}
              </span>
              <SC_StateBadge v-if="stateLabel" :class="{ failed: collection.failed }">{{
                stateLabel
              }}</SC_StateBadge>
            </SC_Kind>
            <SC_Name>{{ collection.caption || t('media.untitled') }}</SC_Name>
            <router-link :to="authorPath" class="author">
              <Avatar
                :src="authorAvatar"
                :alt="authorName"
                :fallback-text="authorName"
                :size="24"
              />
              <span>{{ authorName }}</span>
            </router-link>
            <SC_Meta>{{ meta }}</SC_Meta>
            <SC_Description v-if="collection.description">{{
              collection.description
            }}</SC_Description>
            <SC_Actions>
              <Button
                v-if="mediaItems.length"
                type="primary"
                data-testid="play-all"
                @click="play(false)"
              >
                <template #icon><PlayIcon /></template>
                {{ t('media.playAll') }}
              </Button>
              <Button v-if="mediaItems.length > 1" @click="play(true)">
                <template #icon><ShuffleIcon /></template>
                {{ t('media.shuffle') }}
              </Button>
              <OfflineDownloadAllButton v-if="kind !== 'posts'" :posts="livePosts" />
              <Button @click="share">
                <template #icon><ShareAltOutlined /></template>
                {{ t('collections.share') }}
              </Button>
              <Button
                v-if="canShareToChat && !collection.pending"
                data-testid="collection-share-to-chat"
                @click="sendToChat"
              >
                <template #icon><SendOutlined /></template>
                {{ t('shareToChat.action') }}
              </Button>
              <template v-if="isOwn && !collection.pending">
                <Button @click="edit">
                  <template #icon><EditOutlined /></template>
                  {{ t('collections.edit') }}
                </Button>
                <Button data-testid="collection-make-private" @click="toPrivate">
                  <template #icon><LockOutlined /></template>
                  {{ t('lists.makePrivate') }}
                </Button>
                <Button danger @click="confirmDelete">
                  <template #icon><DeleteOutlined /></template>
                  {{ t('collections.delete') }}
                </Button>
              </template>
              <Button v-if="isOwn && collection.failed" @click="dismissFailed">
                {{ t('collections.dismissFailed') }}
              </Button>
            </SC_Actions>
          </SC_HeaderInfo>
        </SC_Header>

        <SC_Removed v-if="removedCount">
          {{ t('collections.removedItems', { n: removedCount }, removedCount) }}
          <Button v-if="isOwn && !collection.pending" size="small" @click="dropRemoved">
            {{ t('collections.dropRemoved') }}
          </Button>
        </SC_Removed>

        <VideoGrid
          v-if="kind === 'video'"
          :posts="livePosts"
          :info="info"
          :loading="loading"
          :error="false"
          :has-more="false"
          :empty-text="t('collections.empty')"
          :source="source"
          playable
        />
        <TrackList
          v-else-if="kind === 'audio'"
          :posts="livePosts"
          :info="info"
          :source="source"
          numbered
        />
        <SC_Posts v-else>
          <PostCard v-for="post in livePosts" :key="postId(post)" :post="post" />
          <SC_Status v-if="!livePosts.length && !loading">{{ t('collections.empty') }}</SC_Status>
        </SC_Posts>
      </template>
    </SC_SectionPage>
  </SC_SectionWork>
</template>

<script setup lang="ts">
// Страница коллекции или плейлиста (`/collection/<txid>`, по ссылке прежнего
// клиента `collection?c=<txid>`). Видео — сеткой, аудио — треками с номерами,
// публикации — карточками, как лента. Удалённые элементы считаются отдельно:
// автор может убрать их одной правкой.

import Modal from '@/components/modal'
import Button from '@/components/button'
import {
  AudioPlaylistIcon,
  CollectionIcon,
  DeleteOutlined,
  EditOutlined,
  GlobalOutlined,
  LockOutlined,
  PlayIcon,
  SendOutlined,
  ShareAltOutlined,
  ShuffleIcon,
  VideoPlaylistIcon,
} from '@/components/icons'
import Avatar from '@/components/avatar/avatar.vue'
import PostCard from '@/b-components/content/post-card/post-card.vue'
import VideoGrid from '@/b-components/media/video-grid/video-grid.vue'
import TrackList from '@/b-components/media/track-list/track-list.vue'
import OfflineDownloadAllButton from '@/b-components/offline-video/offline-download-all-button.vue'
import { SC_SectionPage, SC_SectionWork } from '../media-section/media-section.styled'
import {
  SC_Actions,
  SC_CoverIcon,
  SC_Description,
  SC_Header,
  SC_HeaderCover,
  SC_HeaderInfo,
  SC_Kind,
  SC_Meta,
  SC_Name,
  SC_Posts,
  SC_Removed,
  SC_StateBadge,
  SC_Status,
} from './collection-page.styled'

import { useI18n } from 'vue-i18n'
import { postId } from '@/services/media/media-post'
import { usePublicCollection } from '@/features/media/collections/use-public-collection'
const { t } = useI18n()
const {
  loading,
  collection,
  failed,
  kind,
  coverSrc,
  onCoverError,
  stateLabel,
  authorPath,
  authorName,
  authorAvatar,
  meta,
  mediaItems,
  play,
  livePosts,
  share,
  canShareToChat,
  sendToChat,
  isOwn,
  edit,
  toPrivate,
  confirmDelete,
  dismissFailed,
  removedCount,
  dropRemoved,
  info,
  source,
} = usePublicCollection((options) => Modal.confirm(options))
</script>
