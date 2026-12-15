<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Headphones, Film, ListPlus, Play } from '@lucide/vue'
import { useRelatedPlayback } from '@/features/media/use-related-playback'
import {
  mediaArtist,
  mediaTitle,
  mediaTypeOf,
  postId,
  formatDuration,
} from '@/services/media/media-post'
import type { AdaptedPost } from '@/types/adapted-post'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Related } from './related.styled'

const props = defineProps<{ post: AdaptedPost }>()
const emit = defineEmits<{ start: [] }>()
const { t } = useI18n()
const { videos, playable, startList, coverOf, failed, durationOf, currentId, playNext } =
  useRelatedPlayback(props)
function start() {
  startList()
  emit('start')
}
</script>
<template>
  <SC_Related
    v-if="videos.length"
    data-testid="related-media"
    :aria-label="t('relatedVideos.title')"
  >
    <header>
      <h3>{{ t('relatedVideos.title') }}</h3>
      <OrbitButton v-if="playable.length" variant="soft" data-testid="related-play" @click="start">
        <Play :size="16" />{{ t('media.playAll') }}
      </OrbitButton>
    </header>
    <ul>
      <li v-for="item in videos" :key="postId(item)">
        <router-link :to="'/post/' + postId(item)">
          <span class="cover">
            <img
              v-if="coverOf(item) && !failed.has(postId(item))"
              :src="coverOf(item)!"
              alt=""
              loading="lazy"
              referrerpolicy="no-referrer"
              @error="failed.add(postId(item))"
            />
            <component :is="item.type === 'audio' ? Headphones : Film" :size="18" />
          </span>
          <span class="title">
            <b :title="mediaTitle(item)">{{ mediaTitle(item) || t('relatedVideos.untitled') }}</b>
            <small
              >{{ mediaArtist(item) }} <time>{{ formatDuration(durationOf(item)) }}</time></small
            >
          </span>
        </router-link>
        <OrbitButton
          v-if="currentId && currentId !== postId(item) && mediaTypeOf(item)"
          variant="ghost"
          :title="t('media.playNext')"
          :icon-label="t('media.playNext') + ' - ' + mediaTitle(item)"
          @click="playNext(item)"
          ><ListPlus :size="18"
        /></OrbitButton>
      </li>
    </ul>
  </SC_Related>
</template>
