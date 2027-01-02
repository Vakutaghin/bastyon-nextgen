<script setup lang="ts">
import ListeningTools from '@/ui/listening/listening-tools.vue'
import { useI18n } from 'vue-i18n'
import {
  Ellipsis,
  ListMusic,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  AudioLines,
} from '@lucide/vue'
import { useViewport } from '@/composables/use-viewport'
import { formatDuration } from '@/services/media/media-post'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
import AudioSeek from './audio-seek.vue'
import { usePanel } from './use-panel'
import { SC_Dock, SC_Queue, SC_Tracks, SC_Consent } from './styled'
const { t } = useI18n()
const { shell } = useViewport()
const { p, setRef, more, select, choose } = usePanel()
</script>
<template>
  <SC_Dock
    v-if="p.visible && p.current"
    :ref="setRef"
    :data-mode="shell"
    data-screen-edge="bottom"
    data-testid="mini-player"
    role="region"
    :aria-label="t('media.player')"
  >
    <SC_Consent v-if="p.state.torBlocked" data-testid="mini-player-tor" role="status">
      {{ t('torMedia.audioBypassBody') }}
      <OrbitButton @click="p.acceptTorBypass">{{ t('torMedia.audioBypassOk') }}</OrbitButton>
    </SC_Consent>
    <AudioSeek v-else :duration="p.duration" :position="p.state.position" @seek="p.onSeek" />
    <div class="controls">
      <button
        type="button"
        class="info"
        :aria-label="t('media.openPost')"
        :title="p.current.title"
        @click="p.openPost"
      >
        <span class="art"
          ><img
            v-if="p.cover && !p.coverFailed"
            alt=""
            :src="p.cover"
            referrerpolicy="no-referrer"
            @error="p.coverFailed = true" /><Music v-else :size="20"
        /></span>
        <span class="track"
          ><strong>{{ p.current.title || t('media.untitled') }}</strong>
          <small v-if="p.state.error" role="alert">{{ p.state.error }}</small>
          <small v-else
            ><span>{{ p.current.artist }}</span>
            <time v-if="p.duration"
              >{{ formatDuration(p.state.position) || '0:00' }} /
              {{ formatDuration(p.duration) }}</time
            ></small
          ></span
        >
      </button>
      <ListeningTools
        v-if="!p.state.torBlocked"
        mini
        :id="p.current.id"
        :duration="p.duration"
        :position="p.state.position"
        :playing="p.state.playing"
        :chapters="p.current.chapters"
        :timer="p.sleep"
        :parts="p.parts"
        @part="p.jump"
        @seek="p.seekTime"
      />
      <OrbitButton variant="ghost" :icon-label="t('media.previous')" @click="p.back"
        ><SkipBack :size="19"
      /></OrbitButton>
      <OrbitButton
        :icon-label="
          t(p.state.error ? 'media.retry' : p.state.playing ? 'media.pause' : 'media.play')
        "
        data-testid="mini-player-toggle"
        :disabled="p.state.torBlocked"
        :busy="p.state.loading && !p.state.playing && !p.state.error"
        @click="p.toggle"
      >
        <component
          :is="p.state.error ? RotateCw : p.state.playing ? Pause : Play"
          v-if="!p.state.loading || p.state.playing || p.state.error"
          :size="19"
        />
      </OrbitButton>
      <OrbitButton
        variant="ghost"
        :icon-label="t('media.next')"
        :disabled="!p.queue.hasNext"
        @click="p.next"
        ><SkipForward :size="19"
      /></OrbitButton>
      <OrbitButton
        variant="ghost"
        :icon-label="t('media.queue')"
        :aria-expanded="p.listOpen"
        aria-haspopup="dialog"
        @click="p.listOpen = true"
        ><ListMusic :size="21"
      /></OrbitButton>
      <OrbitMenu :label="t('media.more')" :items="more" compact @select="select"
        ><Ellipsis :size="20"
      /></OrbitMenu>
    </div>
    <OrbitDialog v-model:open="p.listOpen" :title="t('media.queue')">
      <SC_Queue data-testid="mini-player-queue">
        <div class="head">
          <button
            v-if="p.queue.source?.path"
            type="button"
            data-testid="mini-player-source"
            :title="t('media.openPlaylist')"
            @click="p.openSource"
          >
            {{ p.queue.source.title || t('media.openPlaylist') }}
          </button>
          <strong v-else>{{ p.queue.source?.title || t('media.queue') }}</strong>
          <OrbitButton
            :variant="p.queue.shuffle ? 'soft' : 'ghost'"
            :icon-label="t('media.shuffle')"
            :title="t('media.shuffle')"
            :aria-pressed="p.queue.shuffle"
            @click="p.queue.toggleShuffle()"
            ><Shuffle :size="18"
          /></OrbitButton>
          <OrbitButton
            :variant="p.queue.repeat === 'off' ? 'ghost' : 'soft'"
            :icon-label="p.repeatLabel"
            :title="p.repeatLabel"
            @click="p.queue.cycleRepeat()"
            ><component :is="p.queue.repeat === 'one' ? Repeat1 : Repeat" :size="19"
          /></OrbitButton>
        </div>
        <SC_Tracks>
          <ol ref="rows">
            <li v-for="(index, n) in p.queue.order" :key="index">
              <button
                v-if="p.queue.items[index]"
                type="button"
                :aria-current="index === p.queue.currentIndex ? 'true' : undefined"
                @click="choose(index)"
              >
                <AudioLines v-if="index === p.queue.currentIndex" :size="17" /><span v-else>{{
                  n + 1
                }}</span>
                <span class="track"
                  >{{ p.queue.items[index]!.title || t('media.untitled')
                  }}<small>{{ p.queue.items[index]!.artist }}</small></span
                >
                <time>{{ formatDuration(p.queue.items[index]!.duration) }}</time>
              </button>
            </li>
          </ol>
        </SC_Tracks>
      </SC_Queue>
    </OrbitDialog>
  </SC_Dock>
</template>
