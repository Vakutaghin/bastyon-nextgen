<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Pause, Play, RotateCw, LoaderCircle } from '@lucide/vue'
import { useAlbum, type AlbumProps } from '@/features/media/use-album'
import { useMiniPlayer } from '@/features/media/use-mini-player'
import { useAudioRows } from '@/features/media/use-audio-rows'
import { formatDuration } from '@/services/media/media-post'
import OrbitButton from '../controls/orbit-button.vue'
import AudioSeek from './audio-seek.vue'
import { SC_Album, SC_Tracks, SC_Consent } from './styled'
const props = defineProps<AlbumProps & { embed?: boolean }>()
const { t } = useI18n()
// Во встройке нет общей оболочки. Очередь принадлежит только этому посту.
if (props.embed) useMiniPlayer()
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
  nowTitle,
  select,
  toggleMain,
  onSeek,
  acceptTorBypass,
} = useAlbum(props)
const { shown, opened, titleOf, rowLabel } = useAudioRows({
  get audios() {
    return list.value
  },
  get current() {
    return currentIndex.value
  },
  get playing() {
    return playing.value
  },
  get expanded() {
    return props.expanded
  },
})
</script>
<template>
  <SC_Album data-testid="post-audios">
    <div class="summary">
      <button
        type="button"
        class="art"
        :aria-label="
          t(isCurrent && state.error ? 'media.retry' : playing ? 'media.pause' : 'media.play')
        "
        data-testid="post-audios-play"
        @click="toggleMain"
      >
        <img
          v-if="cover && !coverFailed"
          :src="cover"
          alt=""
          referrerpolicy="no-referrer"
          @error="coverFailed = true"
        />
        <LoaderCircle
          v-if="isCurrent && state.loading && !state.error"
          class="loading"
          :size="24"
        />
        <RotateCw v-else-if="isCurrent && state.error" :size="22" /><Pause
          v-else-if="playing"
          :size="23"
        /><Play v-else :size="23" />
      </button>
      <div class="details">
        <strong :title="nowTitle">{{ nowTitle }}</strong>
        <small v-if="isCurrent && state.error" role="alert">{{ state.error }}</small>
        <template v-else-if="isCurrent && !state.torBlocked">
          <AudioSeek :duration="duration" :position="state.position" @seek="onSeek" />
          <small
            >{{ formatDuration(state.position) || '0:00'
            }}<template v-if="duration"> / {{ formatDuration(duration) }}</template></small
          >
        </template>
        <small v-else
          >{{ t('media.parts', { n: list.length }, list.length)
          }}<template v-if="total"> - {{ formatDuration(total) }}</template></small
        >
      </div>
    </div>
    <SC_Consent v-if="isCurrent && state.torBlocked" role="status"
      >{{ t('torMedia.audioBypassBody')
      }}<OrbitButton @click="acceptTorBypass">{{
        t('torMedia.audioBypassOk')
      }}</OrbitButton></SC_Consent
    >
    <SC_Tracks>
      <ol>
        <li v-for="(row, i) in shown" :key="row.url">
          <button
            type="button"
            :aria-current="currentIndex === i ? 'true' : undefined"
            :aria-label="rowLabel(i)"
            data-testid="post-audio-row"
            @click="select(i)"
          >
            <component v-if="currentIndex === i" :is="playing ? Pause : Play" :size="16" /><span
              v-else
              >{{ i + 1 }}</span
            >
            <span class="track" :title="titleOf(i)">{{ titleOf(i) }}</span>
            <time>{{ formatDuration(row.duration) }}</time>
          </button>
        </li>
      </ol>
    </SC_Tracks>
    <OrbitButton v-if="shown.length < list.length" variant="soft" @click="opened = true">{{
      t('media.showAllParts', { n: list.length })
    }}</OrbitButton>
  </SC_Album>
</template>
