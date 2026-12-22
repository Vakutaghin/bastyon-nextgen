<script setup lang="ts">
import { ref, computed } from 'vue'
import { Play, Star, MessageCircle } from '@lucide/vue'
import type { AdaptedPost } from '@/types/adapted-post'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { useChannelPost } from '@/features/messenger/room/use-channel-post'
import Gallery from '../media/gallery.vue'
import { SC_Post } from './settings.styled'
const props = defineProps<{ post: AdaptedPost }>()
defineEmits<{ open: [post: AdaptedPost, play: boolean] }>()
const {
  t,
  kind,
  restriction,
  repostLabel,
  truncated,
  text,
  embed,
  isVideo,
  coverFailed,
  videoCover,
  clock,
  fullDate,
} = useChannelPost(props)
const { imageBlocked } = useTorMedia()
const images = computed(() =>
  imageBlocked.value ? [] : props.post.images.filter((url) => !!safeHttpImageUrl(url))
)
const zoom = ref(-1)
</script>
<template>
  <SC_Post data-testid="channel-post" :data-txid="post.txid">
    <small v-if="post.repost">{{ repostLabel }}</small>
    <template v-if="!restriction">
      <div v-if="images.length" class="images">
        <button
          v-for="(image, i) in images"
          :key="i"
          type="button"
          :aria-label="t('messenger.photo')"
          @click="zoom = i"
        >
          <img :src="image" alt="" loading="lazy" referrerpolicy="no-referrer" />
        </button>
      </div>
      <button
        v-else-if="isVideo"
        type="button"
        class="play"
        data-testid="channel-video"
        :aria-label="t('messenger.channel.watchVideo')"
        @click="$emit('open', post, true)"
      >
        <img
          v-if="!imageBlocked && videoCover && safeHttpImageUrl(videoCover)"
          :src="videoCover"
          referrerpolicy="no-referrer"
          loading="lazy"
          alt=""
          @error="coverFailed = true"
        />
        <Play :size="32" fill="currentColor" /><small v-if="embed">{{
          embed.kind === 'vimeo' ? 'Vimeo' : 'YouTube'
        }}</small>
      </button>
    </template>
    <button
      type="button"
      class="bodyText"
      :aria-label="t('messenger.channel.openPost')"
      @click="$emit('open', post, false)"
    >
      <span v-if="restriction">{{ t('postCard.visibility.' + restriction) }}</span>
      <template v-else>
        <small v-if="kind === 'article'">{{ t('messenger.channel.kinds.article') }}</small>
        <strong v-if="post.title">{{ post.title }}</strong>
        <span v-if="text">{{ text }}</span>
        <small v-if="truncated || (!text && !post.title)">{{
          t('messenger.channel.readMore')
        }}</small>
      </template>
      <small class="stats"
        ><template v-if="post.scoreCnt"
          ><Star :size="14" />{{ post.ratingStars.toFixed(1) }}</template
        ><template v-if="post.comments"><MessageCircle :size="14" />{{ post.comments }}</template
        ><time :title="fullDate">{{ clock }}</time></small
      >
    </button>
  </SC_Post>
  <Gallery
    v-if="zoom >= 0 && !restriction && images.length"
    :images="images"
    :start="zoom"
    @close="zoom = -1"
  />
</template>
