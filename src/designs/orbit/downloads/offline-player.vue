<script setup lang="ts">
import { ref } from 'vue'
import { ArrowUpRight, Trash2 } from '@lucide/vue'
import { useVideoModal } from '@/features/media/offline/use-video-modal'
import OrbitPlayer from '../player/orbit-player.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Stream } from '../feed/styled'
import { SC_Info } from './styled'
const { t, store, online, item, avatar, authorName, description, chapters, openPost, remove } =
  useVideoModal()
const failed = ref(false)
</script>
<template>
  <OrbitDialog
    v-if="item"
    :open="true"
    placement="reader"
    :title="item.meta.title || t('media.untitled')"
    @update:open="store.closePlayer()"
  >
    <SC_Stream data-testid="offline-player">
      <OrbitPlayer
        :key="item.id"
        :video-url="item.meta.peertubeUrl"
        autoplay
        :is-audio="item.meta.kind === 'audio'"
        :chapters="chapters"
        :title="item.meta.title || 'Bastyon'"
        :artist="authorName"
      />
      <SC_Info>
        <div>
          <img v-if="avatar && !failed" :src="avatar" alt="" @error="failed = true" /><strong>{{
            authorName
          }}</strong>
        </div>
        <span v-if="item.meta.authorDeleted" data-testid="offline-author-deleted">{{
          t('offlineVideo.authorDeleted')
        }}</span>
        <p v-if="description">{{ description }}</p>
      </SC_Info>
    </SC_Stream>
    <template #actions>
      <OrbitButton
        variant="ghost"
        :icon-label="t('offlineVideo.remove')"
        :title="t('offlineVideo.remove')"
        @click="remove"
        ><Trash2 :size="18"
      /></OrbitButton>
      <OrbitButton v-if="online && item.meta.postId" variant="soft" @click="openPost"
        >{{ t('offlineVideo.openPost') }} <ArrowUpRight :size="17"
      /></OrbitButton>
    </template>
  </OrbitDialog>
</template>
