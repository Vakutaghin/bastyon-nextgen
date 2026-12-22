<template>
  <SC_Card
    :class="{ done }"
    data-testid="offline-card"
    :data-status="item.state.status"
    :role="done ? 'button' : undefined"
    :tabindex="done ? 0 : undefined"
    @click="done && store.openPlayer(item.id)"
    @keydown.enter="done && store.openPlayer(item.id)"
  >
    <SC_Thumb>
      <img v-if="thumb && !thumbFailed" :src="thumb" alt="" @error="thumbFailed = true" />
      <SoundOutlined v-else-if="item.meta.kind === 'audio'" />
      <PlayCircleOutlined v-else />
      <span v-if="durationText" class="duration">{{ durationText }}</span>
    </SC_Thumb>
    <SC_CardBody>
      <SC_CardTitle>{{ item.meta.title || t('media.untitled') }}</SC_CardTitle>
      <SC_CardMeta>{{ authorName }}</SC_CardMeta>
      <SC_CardStatus :class="statusClass">
        <span>{{ statusText }}</span>
        <SC_Deleted v-if="item.meta.authorDeleted" data-testid="offline-author-deleted">
          <DeleteOutlined /> {{ t('offlineVideo.authorDeleted') }}
        </SC_Deleted>
        <SC_AutoBadge v-if="autoDaysLeft" data-testid="offline-auto-badge">
          {{ t('offlineVideo.autoBadge', { n: autoDaysLeft }, autoDaysLeft) }}
        </SC_AutoBadge>
      </SC_CardStatus>
      <SC_Progress v-if="showProgress" :value="received" :max="total || 1" />
      <SC_CardActions @click.stop>
        <Button v-if="active" size="small" @click="store.pause(item.id)">
          {{ t('offlineVideo.pause') }}
        </Button>
        <Button
          v-else-if="item.state.status === 'paused'"
          size="small"
          @click="store.resume(item.id)"
        >
          {{ t('offlineVideo.resume') }}
        </Button>
        <Button
          v-else-if="item.state.status === 'failed'"
          size="small"
          type="primary"
          @click="store.resume(item.id)"
        >
          {{ t('offlineVideo.retry') }}
        </Button>
        <Button
          v-if="done"
          size="small"
          data-testid="offline-save-file"
          :loading="saving === item.id"
          @click="save(item)"
        >
          {{ t('offlineVideo.saveFile') }}
        </Button>
        <Button
          v-if="autoDaysLeft"
          size="small"
          data-testid="offline-keep"
          @click="store.keep(item.id)"
        >
          {{ t('offlineVideo.keep') }}
        </Button>
        <Button size="small" danger data-testid="offline-remove" @click="store.remove(item.id)">
          {{ done ? t('offlineVideo.remove') : t('offlineVideo.cancel') }}
        </Button>
      </SC_CardActions>
    </SC_CardBody>
  </SC_Card>
</template>

<script setup lang="ts">
import Button from '@/components/button'
import { DeleteOutlined, PlayCircleOutlined, SoundOutlined } from '@/components/icons'
import {
  SC_AutoBadge,
  SC_Card,
  SC_CardActions,
  SC_CardBody,
  SC_CardMeta,
  SC_CardStatus,
  SC_CardTitle,
  SC_Deleted,
  SC_Progress,
  SC_Thumb,
} from './offline-video.styled'
import type { OfflineItem } from '@/services/offline-video/types'
import { useDownloadCard } from '@/features/media/offline/use-download-card'
const props = defineProps<{ item: OfflineItem }>()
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
