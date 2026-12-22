<template>
  <Modal
    :open="!!item"
    :width="860"
    :centered="true"
    :footer="null"
    :destroy-on-close="true"
    @cancel="store.closePlayer()"
  >
    <SC_PlayerBody v-if="item" data-testid="offline-player">
      <VideoPlayer
        :video-url="item.meta.peertubeUrl"
        :autoplay="true"
        :is-audio="item.meta.kind === 'audio'"
        :chapters="chapters"
        :title="item.meta.title || 'Bastyon'"
        :artist="authorName"
      />
      <SC_PlayerTitle>{{ item.meta.title || t('media.untitled') }}</SC_PlayerTitle>
      <SC_PlayerAuthor>
        <img v-if="avatar" :src="avatar" alt="" />
        <span>{{ authorName }}</span>
      </SC_PlayerAuthor>
      <SC_PlayerLinks>
        <SC_Deleted v-if="item.meta.authorDeleted" data-testid="offline-author-deleted">
          <DeleteOutlined /> {{ t('offlineVideo.authorDeleted') }}
        </SC_Deleted>
        <Button v-if="online && item.meta.postId" size="small" @click="openPost">
          {{ t('offlineVideo.openPost') }}
        </Button>
        <Button size="small" danger @click="remove">{{ t('offlineVideo.remove') }}</Button>
      </SC_PlayerLinks>
      <SC_PlayerDescription v-if="description">{{ description }}</SC_PlayerDescription>
    </SC_PlayerBody>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Button from '@/components/button'
import VideoPlayer from '@/b-components/content/video-player/video-player.vue'
import { DeleteOutlined } from '@/components/icons'
import {
  SC_Deleted,
  SC_PlayerAuthor,
  SC_PlayerBody,
  SC_PlayerDescription,
  SC_PlayerLinks,
  SC_PlayerTitle,
} from './offline-video.styled'
import { useVideoModal } from '@/features/media/offline/use-video-modal'

const { t, store, online, item, avatar, authorName, description, chapters, openPost, remove } =
  useVideoModal()
</script>
