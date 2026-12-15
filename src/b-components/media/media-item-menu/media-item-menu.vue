<template>
  <Dropdown v-if="type" v-model:open="open" :trigger="['click']" placement="bottomRight">
    <SC_MenuButton
      type="button"
      :aria-label="t('media.actions')"
      data-testid="media-item-menu"
      @click.stop.prevent
    >
      <MoreOutlined />
    </SC_MenuButton>
    <template #overlay>
      <Menu :items="items" @click="onClick" />
    </template>
  </Dropdown>
</template>

<script setup lang="ts">
// Меню ролика или трека: в очередь, «Избранное», «Смотреть позже», «Добавить
// в…», скачать для просмотра без сети, отправить в чат и скопировать ссылку.

import { computed, h, ref, type Component } from 'vue'

import Dropdown from '@/components/dropdown'
import Menu from '@/components/menu'
import {
  AddToListIcon,
  AudioPlaylistIcon,
  BookFilled,
  BookOutlined,
  DeleteOutlined,
  DownloadOutlined,
  LinkIcon,
  MoreOutlined,
  SendOutlined,
  SkipForwardIcon,
  WatchLaterIcon,
} from '@/components/icons'
import { useMediaActions, type MediaAction } from '@/features/media/use-media-actions'
import type { AdaptedPost } from '@/types/adapted-post'
import { useI18n } from 'vue-i18n'
import { SC_MenuButton } from './media-item-menu.styled'
const props = defineProps<{ post: AdaptedPost }>()
const { t } = useI18n()
const open = ref(false)
const icons: Record<MediaAction, Component> = {
  add: AddToListIcon,
  end: AudioPlaylistIcon,
  favorites: BookOutlined,
  'offline-remove': DeleteOutlined,
  offline: DownloadOutlined,
  'copy-link': LinkIcon,
  chat: SendOutlined,
  next: SkipForwardIcon,
  'watch-later': WatchLaterIcon,
}
const menu = useMediaActions(props)
const type = menu.type
const items = computed(() =>
  menu.items.value.map(({ key, label, active }) => ({
    key,
    label,
    icon: () => h(active ? BookFilled : icons[key]),
  }))
)
function onClick({ key }: { key: string | number }) {
  open.value = false
  menu.select(key)
}
</script>
