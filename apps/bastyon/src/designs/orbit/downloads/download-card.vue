<script setup lang="ts">
import { ArrowDownToLine, Music2, Pause, Pin, Play, RefreshCw, Trash2, Video, X } from '@lucide/vue'
import type { OfflineItem } from '@/services/offline-video/types'
import { useDownloadCard } from '@/features/media/offline/use-download-card'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Card } from './styled'
const props = defineProps<{ item: OfflineItem; compact?: boolean }>()
defineEmits<{ play: [] }>()
const {
  t,
  store,
  saving,
  save,
  thumb,
  thumbFailed,
  done,
  active,
  received,
  total,
  showProgress,
  durationText,
  authorName,
  statusText,
  autoDaysLeft,
  statusClass,
} = useDownloadCard(props)
</script>
<template>
  <SC_Card
    :class="{ compact }"
    :data-testid="compact ? 'header-download' : 'offline-card'"
    :data-status="item.state.status"
  >
    <component
      :is="done ? 'button' : 'div'"
      class="summary"
      :type="done ? 'button' : undefined"
      :data-testid="done && compact ? 'header-download-play' : undefined"
      :aria-label="
        done ? t('offlineVideo.play') + ' ' + (item.meta.title || t('media.untitled')) : undefined
      "
      @click="done && $emit('play')"
    >
      <span class="art">
        <img v-if="thumb && !thumbFailed" :src="thumb" alt="" @error="thumbFailed = true" />
        <component v-else :is="item.meta.kind === 'audio' ? Music2 : Video" :size="24" />
        <i v-if="done"><Play :size="16" fill="currentColor" /></i>
        <time v-if="durationText && !compact">{{ durationText }}</time>
      </span>
      <span class="info">
        <strong>{{ item.meta.title || t('media.untitled') }}</strong>
        <span v-if="authorName">{{ authorName }}</span>
        <span :class="statusClass"
          >{{ statusText
          }}<b v-if="item.meta.kind === 'video' && item.meta.height"
            >{{ item.meta.height }}p</b
          ></span
        >
        <progress
          v-if="showProgress"
          :aria-label="statusText"
          :max="total || 1"
          :value="total ? received : undefined"
        />
      </span>
    </component>
    <div v-if="item.meta.authorDeleted || autoDaysLeft" class="note">
      <span v-if="item.meta.authorDeleted" data-testid="offline-author-deleted">{{
        t('offlineVideo.authorDeleted')
      }}</span>
      <span v-if="autoDaysLeft" data-testid="offline-auto-badge">{{
        t('offlineVideo.autoBadge', { n: autoDaysLeft }, autoDaysLeft)
      }}</span>
    </div>
    <div class="actions">
      <OrbitButton v-if="active" variant="soft" @click="store.pause(item.id)"
        ><Pause :size="16" />{{ t('offlineVideo.pause') }}</OrbitButton
      >
      <OrbitButton v-else-if="!done" variant="soft" @click="store.resume(item.id)">
        <component :is="item.state.status === 'failed' ? RefreshCw : Play" :size="16" />{{
          t(item.state.status === 'failed' ? 'offlineVideo.retry' : 'offlineVideo.resume')
        }}
      </OrbitButton>
      <OrbitButton
        v-else
        variant="soft"
        :data-testid="compact ? 'header-download-save' : 'offline-save-file'"
        :busy="saving === item.id"
        @click="save(item)"
        ><ArrowDownToLine :size="17" />{{ t('offlineVideo.saveFile') }}</OrbitButton
      >
      <OrbitButton
        v-if="autoDaysLeft"
        variant="ghost"
        data-testid="offline-keep"
        @click="store.keep(item.id)"
        ><Pin :size="16" />{{ t('offlineVideo.keep') }}</OrbitButton
      >
      <OrbitButton
        variant="ghost"
        class="remove"
        :title="t(done ? 'offlineVideo.remove' : 'offlineVideo.cancel')"
        :icon-label="t(done ? 'offlineVideo.remove' : 'offlineVideo.cancel')"
        data-testid="offline-remove"
        @click="store.remove(item.id)"
        ><component :is="done ? Trash2 : X" :size="18"
      /></OrbitButton>
    </div>
  </SC_Card>
</template>
