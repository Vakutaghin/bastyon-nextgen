<template>
  <SC_Album data-testid="post-audios">
    <SC_AlbumHead>
      <SC_AlbumCover
        type="button"
        :aria-label="playing ? t('media.pause') : t('media.play')"
        data-testid="post-audios-play"
        @click="toggleMain"
      >
        <img v-if="cover && !coverFailed" :src="cover" alt="" @error="coverFailed = true" />
        <span class="overlay" aria-hidden="true">
          <LoadingOutlined v-if="isCurrent && state.loading && !state.error" spin />
          <PauseIcon v-else-if="playing" />
          <PlayIcon v-else />
        </span>
      </SC_AlbumCover>

      <SC_AlbumInfo>
        <span class="now" :title="nowTitle">{{ nowTitle }}</span>
        <template v-if="isCurrent">
          <span v-if="state.error" class="error" role="alert">{{ state.error }}</span>
          <template v-else>
            <SC_Seek
              type="range"
              min="0"
              step="1"
              :max="duration || 0"
              :value="state.position"
              :progress="progress"
              :aria-label="t('media.position')"
              @input="onSeek"
            />
            <span class="meta">
              {{ formatDuration(state.position) || '0:00'
              }}<template v-if="duration"> / {{ formatDuration(duration) }}</template>
            </span>
          </template>
        </template>
        <span v-else class="meta">
          {{ t('media.parts', { n: list.length }, list.length)
          }}<template v-if="total"> · {{ formatDuration(total) }}</template>
        </span>
      </SC_AlbumInfo>
    </SC_AlbumHead>

    <!-- Мини-плеер с тем же вопросом бывает закрыт окном поста. -->
    <SC_Tor v-if="isCurrent && state.torBlocked" role="status">
      <span>{{ t('torMedia.audioBypassBody') }}</span>
      <Button size="small" @click="acceptTorBypass">{{ t('torMedia.audioBypassOk') }}</Button>
    </SC_Tor>

    <PostAudioRows
      :audios="list"
      :current="currentIndex"
      :playing="playing"
      :expanded="expanded"
      @select="select"
    />
  </SC_Album>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Button from '@/components/button'
import { LoadingOutlined, PauseIcon, PlayIcon } from '@/components/icons'
import { formatDuration } from '@/services/media/media-post'
import { useAlbum, type AlbumProps } from '@/features/media/use-album'
import PostAudioRows from './post-audio-rows.vue'
import {
  SC_Album,
  SC_AlbumCover,
  SC_AlbumHead,
  SC_AlbumInfo,
  SC_Seek,
  SC_Tor,
} from './post-audios.styled'

const props = defineProps<AlbumProps>()
const { t } = useI18n()
const {
  state,
  list,
  total,
  cover,
  coverFailed,
  isCurrent,
  currentIndex,
  playing,
  duration,
  progress,
  nowTitle,
  select,
  toggleMain,
  onSeek,
  acceptTorBypass,
} = useAlbum(props)
</script>
