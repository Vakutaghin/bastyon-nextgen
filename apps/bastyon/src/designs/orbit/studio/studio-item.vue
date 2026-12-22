<script setup lang="ts">
import { computed } from 'vue'
import { ChartColumn, Ellipsis, Headphones, Play, Film, Clock } from '@lucide/vue'
import { formatDuration } from '@/services/video-uploader/utils/video-formatter'
import { useTorMedia } from '@/composables/use-tor-media'
import { useStudioItem } from '@/features/media/studio/use-studio-item'
import type { ServerVideo } from '@/features/media/studio/use-server-videos'
import type { DetailsTab } from '@/features/media/studio/use-studio'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
const props = defineProps<{ video: ServerVideo; publishing: boolean; openingTxid: string | null }>()
const emit = defineEmits<{
  details: [tab: DetailsTab]
  play: []
  'open-post': [txid: string]
  'create-post': []
  remove: []
}>()
const { imageBlocked } = useTorMedia()
const {
  t,
  thumbSrc,
  onThumbError,
  metaLine,
  postItems,
  playable,
  thumbLabel,
  shareLink,
  canShareToChat,
  shareToChat,
  copyLink,
} = useStudioItem(props)
const menu = computed(() => [
  ...(playable.value
    ? [{ id: 'play', label: t(props.video.isAudio ? 'mediaStudio.listen' : 'mediaStudio.watch') }]
    : []),
  { id: 'details', label: t('mediaStudio.tabDetails') },
  ...(shareLink.value ? [{ id: 'link', label: t('mediaStudio.copyLink') }] : []),
  ...(shareLink.value && canShareToChat.value
    ? [{ id: 'chat', label: t('shareToChat.action') }]
    : []),
  ...(props.video.posted || props.publishing
    ? [{ id: 'post', label: t('videoStudio.createPost') }]
    : []),
  { id: 'remove', label: t('videoStudio.delete') },
])
function select(id: string) {
  if (id === 'play') emit('play')
  if (id === 'details') emit('details', 'details')
  if (id === 'link') void copyLink()
  if (id === 'chat' && shareLink.value)
    shareToChat({ link: shareLink.value.chatUrl, title: props.video.name })
  if (id === 'post') emit('create-post')
  if (id === 'remove') emit('remove')
}
function openRow(event: MouseEvent) {
  if (!(event.target as HTMLElement).closest('button')) emit('details', 'details')
}
</script>
<template>
  <li @click="openRow">
    <button
      type="button"
      class="preview"
      :aria-label="thumbLabel"
      @click="playable ? emit('play') : emit('details', 'details')"
    >
      <img
        v-if="thumbSrc && !imageBlocked"
        :src="thumbSrc"
        loading="lazy"
        alt=""
        referrerpolicy="no-referrer"
        @error="onThumbError"
      />
      <component v-else :is="video.isAudio ? Headphones : Film" :size="34" />

      <b v-if="video.duration">{{ formatDuration(video.duration) }}</b>
      <i v-if="thumbSrc && !imageBlocked"
        ><Play v-if="playable" :size="19" /><Clock v-else :size="19"
      /></i>
    </button>
    <div class="info">
      <div class="status">
        <span v-if="video.isAudio">{{ t('mediaStudio.audio') }}</span>
        <span v-if="video.duration" class="duration">{{ formatDuration(video.duration) }}</span>
        <span v-if="video.processing">{{ t('videoStudio.processing') }}</span>
        <span :class="{ posted: video.posted }">{{
          t(
            video.posted
              ? 'videoStudio.posted'
              : publishing
                ? 'videoStudio.publishing'
                : 'videoStudio.notPosted'
          )
        }}</span>
      </div>
      <button class="name" type="button" :title="video.name" @click="emit('details', 'details')">
        {{ video.name }}
      </button>
      <p>{{ video.description || t('mediaStudio.noDescription') }}</p>
      <small>{{ metaLine }}</small>
    </div>
    <div class="actions">
      <OrbitMenu
        v-if="postItems.length > 1"
        :label="t('videoStudio.openPosts', { count: postItems.length })"
        :items="
          postItems.map((p) => ({ id: p.key, label: p.label || t('mediaStudio.untitledPost') }))
        "
        @select="emit('open-post', $event)"
      />
      <OrbitButton
        v-else-if="postItems.length"
        variant="soft"
        :busy="postItems[0]!.key === openingTxid"
        @click="emit('open-post', postItems[0]!.key)"
        >{{ t('videoStudio.openPost') }}</OrbitButton
      >
      <OrbitButton
        v-else-if="!video.posted && !publishing"
        variant="soft"
        @click="emit('create-post')"
        >{{ t('videoStudio.createPost') }}</OrbitButton
      >
      <OrbitButton
        variant="ghost"
        :title="t('mediaStudio.tabStats')"
        :icon-label="t('mediaStudio.tabStats')"
        @click="emit('details', 'stats')"
        ><ChartColumn :size="19"
      /></OrbitButton>
      <OrbitMenu compact :items="menu" :label="t('mediaStudio.more')" @select="select"
        ><Ellipsis :size="20"
      /></OrbitMenu>
    </div>
  </li>
</template>
