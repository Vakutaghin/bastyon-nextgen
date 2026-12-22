<template>
  <SC_PostActionBtn
    v-if="!item"
    type="button"
    :disabled="preparing"
    :aria-label="t('offlineVideo.download')"
    data-testid="offline-download"
    @click="start"
  >
    <LoadingOutlined v-if="preparing" spin />
    <DownloadOutlined v-else />
    <span>{{ t('offlineVideo.download') }}</span>
  </SC_PostActionBtn>

  <Dropdown v-else v-model:open="menuOpen" :trigger="['click']" placement="bottomRight">
    <SC_PostActionBtn
      type="button"
      :aria-label="label"
      :title="statusText"
      data-testid="offline-download"
      :data-status="item.state.status"
    >
      <CheckCircleFilled v-if="item.state.status === 'done'" />
      <OfflineRing
        v-else-if="item.state.status === 'downloading' || item.state.status === 'queued'"
        :value="fraction"
      />
      <ReloadOutlined v-else-if="item.state.status === 'failed'" />
      <PauseCircleOutlined v-else />
      <span>{{ label }}</span>
    </SC_PostActionBtn>
    <template #overlay>
      <Menu :items="menuItems" @click="onMenu" />
    </template>
  </Dropdown>
</template>

<script setup lang="ts">
// Кнопка под роликом, как у YouTube: «Скачать» → кольцо с процентом →
// «Скачано». Во время загрузки — пауза и отмена, после — «Удалить загрузку».

import { computed, h } from 'vue'
import type { OfflinePostLike } from '@/features/media/use-offline-download'
import { useDownloadButton } from '@/features/media/offline/use-download-button'
import Dropdown from '@/components/dropdown'
import Menu from '@/components/menu'
import {
  CheckCircleFilled,
  DeleteOutlined,
  DownloadOutlined,
  LoadingOutlined,
  PauseCircleOutlined,
  PlayIcon,
  ReloadOutlined,
  SaveOutlined,
} from '@/components/icons'
import { SC_PostActionBtn } from '@/b-components/content/post-card/styled'
import OfflineRing from './offline-ring.vue'
const props = defineProps<{ post: OfflinePostLike }>()
const { t, item, preparing, menuOpen, start, fraction, statusText, label, actions, onMenu } =
  useDownloadButton(props)
const icons = {
  pause: PauseCircleOutlined,
  play: PlayIcon,
  retry: ReloadOutlined,
  save: SaveOutlined,
  remove: DeleteOutlined,
  downloads: DownloadOutlined,
}
const menuItems = computed(() =>
  actions.value.map((action) => ({ ...action, icon: () => h(icons[action.icon]) }))
)
</script>
