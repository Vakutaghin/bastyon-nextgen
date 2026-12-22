<script setup lang="ts">
import { shallowRef, watch, useTemplateRef } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Play, Pause, MessageCircle } from '@lucide/vue'
import { useMediaList, type MediaList } from '@/features/media/use-media-list'
import { useLoadMoreSentinel } from '@/composables/use-load-more-sentinel'
import type { AdaptedPost } from '@/types/adapted-post'
import type { LibraryKind } from '@/services/media-library/media-library-doc'
import { mediaArtist, mediaTitle, formatDuration, postId } from '@/services/media/media-post'
import { postAudios } from '@/helpers/content/post-audios'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import FeedCard from '../feed/feed-card.vue'
import RelatedMedia from '../catalog/related-media.vue'
import PostDiscussion from '../post/post-discussion.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
import { SC_Grid, SC_Tracks } from './styled'
import VideoTile from './video-tile.vue'
import MediaMenu from './media-menu.vue'

const props = defineProps<
  MediaList & {
    kind: LibraryKind
    numbered?: boolean
    loading?: boolean
    error?: boolean
    hasMore?: boolean
    emptyText?: string
  }
>()
const emit = defineEmits<{ login: []; filter: []; more: []; retry: [] }>()
const { t } = useI18n()
const route = useRoute()
const reading = shallowRef<AdaptedPost>()
watch(
  () => route.fullPath,
  () => (reading.value = undefined)
)
useLoadMoreSentinel(useTemplateRef<HTMLElement>('sentinel'), () => emit('more'))
const { currentId, startList, play, playing, playLabel, durationOf, coverOf, failed } =
  useMediaList(props)
defineExpose({ startList })
</script>
<template>
  <SC_Stream>
    <SC_Stream v-if="kind === 'posts'" data-testid="media-post-list">
      <FeedCard
        v-for="post in posts"
        :key="postId(post)"
        :post="post"
        @read="reading = post"
        @filter="$emit('filter')"
      />
    </SC_Stream>
    <SC_Grid v-else-if="kind === 'video'" data-testid="video-grid">
      <VideoTile
        v-for="post in posts"
        :key="postId(post)"
        :post="post"
        :info="info.get(post.videoUrl ?? '')"
        :current="currentId === postId(post)"
        @open="reading = post"
        @login="$emit('login')"
        @start="startList(post)"
      />
    </SC_Grid>
    <SC_Tracks v-else-if="posts.length" data-testid="track-list">
      <li
        v-for="(post, index) in posts"
        :key="postId(post)"
        :class="{ current: currentId === postId(post) }"
        data-testid="track-row"
      >
        <small v-if="numbered">{{ index + 1 }}</small
        ><button type="button" class="cover" :aria-label="playLabel(post)" @click="play(index)">
          <img
            v-if="coverOf(post) && !failed.has(postId(post))"
            :src="coverOf(post)!"
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            @error="failed.add(postId(post))"
          />
          <Pause v-if="currentId === postId(post) && playing" :size="20" /><Play
            v-else
            :size="20"
          />
        </button>
        <div class="track">
          <button type="button" :title="mediaTitle(post)" @click="play(index)">
            {{ mediaTitle(post) || t('media.untitled') }}
          </button>
          <router-link
            :to="{ name: 'profile', params: { userName: post.author.name || post.author.address } }"
            >{{ mediaArtist(post) }}</router-link
          >
          <small v-if="postAudios(post).length">{{
            t('media.parts', { n: postAudios(post).length }, postAudios(post).length)
          }}</small>
        </div>
        <time>{{ formatDuration(durationOf(post)) }}</time>
        <router-link
          class="open"
          :to="'/post/' + postId(post)"
          :aria-label="t('media.openPost')"
          :title="t('media.openPost')"
          ><MessageCircle :size="18"
        /></router-link>
        <MediaMenu :post="post" @login="$emit('login')" />
      </li>
    </SC_Tracks>
    <SC_Notice v-if="error" role="alert"
      >{{ t('media.loadFailed')
      }}<OrbitButton @click="$emit('retry')">{{ t('media.retry') }}</OrbitButton></SC_Notice
    >
    <template v-else-if="loading"
      ><span class="visually-hidden" role="status">{{ t('media.loading') }}</span
      ><OrbitSkeleton :rows="posts.length ? 1 : 4"
    /></template>
    <SC_Notice v-else-if="!posts.length" role="status">{{
      emptyText || t('media.empty')
    }}</SC_Notice>
    <div v-if="hasMore && !loading && !error" ref="sentinel" class="sentinel" aria-hidden="true" />
  </SC_Stream>
  <OrbitDialog
    v-if="reading"
    :open="true"
    placement="reader"
    :title="t('routes.post')"
    @update:open="reading = undefined"
  >
    <FeedCard :post="reading" full :autoplay-video="kind === 'video'" @filter="$emit('filter')"
      ><RelatedMedia
        v-if="reading.type === 'video' || reading.type === 'audio'"
        :post="reading"
        @start="reading = undefined" />
      <PostDiscussion :post="reading"
    /></FeedCard>
  </OrbitDialog>
</template>
