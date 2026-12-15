<template>
  <SC_List data-testid="track-list">
    <SC_Track
      v-for="(post, index) in posts"
      :key="postId(post)"
      :class="{ current: postId(post) === currentId }"
      data-testid="track-row"
    >
      <SC_PlayCell type="button" :aria-label="playLabel(post)" @click="play(index)">
        <img
          v-if="coverOf(post) && !failed.has(postId(post))"
          :src="coverOf(post)!"
          alt=""
          loading="lazy"
          @error="failed.add(postId(post))"
        />
        <SC_Number v-else-if="numbered">{{ index + 1 }}</SC_Number>
        <MusicIcon v-else />
        <SC_PlayOverlay>
          <PauseIcon v-if="postId(post) === currentId && playing" />
          <PlayIcon v-else />
        </SC_PlayOverlay>
      </SC_PlayCell>

      <SC_TrackText>
        <SC_TrackTitle type="button" :title="mediaTitle(post)" @click="play(index)">
          {{ mediaTitle(post) || t('media.untitled') }}
        </SC_TrackTitle>
        <router-link :to="`/${post.author?.name || post.author?.address}`" class="artist">
          {{ mediaArtist(post) }}
        </router-link>
        <!-- Аудиокнига, альбом: в одном посте несколько записей. -->
        <span v-if="postAudios(post).length" class="parts">{{
          t('media.parts', { n: postAudios(post).length }, postAudios(post).length)
        }}</span>
      </SC_TrackText>

      <SC_TrackDuration>{{ formatDuration(durationOf(post)) }}</SC_TrackDuration>
      <router-link :to="`/post/${postId(post)}`" class="open" :aria-label="t('media.openPost')">
        <MessageOutlined />
      </router-link>
      <MediaItemMenu :post="post" />
      <slot name="row-extra" :post="post" :index="index" />
    </SC_Track>
  </SC_List>
</template>

<script setup lang="ts">
// Треки строками: обложка, название, автор, длительность. Нажатие запускает
// очередь из всего списка с этого трека — мини-плеер играет дальше подряд.

import { PauseIcon, PlayIcon, MessageOutlined, MusicIcon } from '@/components/icons'
import { useI18n } from 'vue-i18n'
import { postAudios } from '@/helpers/content/post-audios'
import { formatDuration, mediaArtist, mediaTitle, postId } from '@/services/media/media-post'
import { useMediaList, type MediaList } from '@/features/media/use-media-list'
import MediaItemMenu from '../media-item-menu/media-item-menu.vue'
import {
  SC_List,
  SC_Number,
  SC_PlayCell,
  SC_PlayOverlay,
  SC_Track,
  SC_TrackDuration,
  SC_TrackText,
  SC_TrackTitle,
} from './track-list.styled'

const props = defineProps<MediaList & { numbered?: boolean }>()
const { t } = useI18n()
const { currentId, playing, failed, coverOf, playLabel, durationOf, play } = useMediaList(props)
</script>
