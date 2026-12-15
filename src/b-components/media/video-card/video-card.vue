<template>
  <SC_Card :class="{ current }" data-testid="video-card">
    <router-link v-slot="{ href }" :to="to" custom>
      <SC_ThumbLink :href="href" :aria-label="title" :class="{ portrait }" @click="onOpen">
        <img
          v-if="thumbSrc"
          :src="thumbSrc"
          alt=""
          loading="lazy"
          @load="onThumbLoad"
          @error="onThumbError"
        />
        <SC_ThumbFallback v-else><PlayCircleOutlined /></SC_ThumbFallback>
        <SC_Duration v-if="duration">{{ duration }}</SC_Duration>
        <SC_Badge v-if="badge">{{ badge }}</SC_Badge>
      </SC_ThumbLink>
    </router-link>

    <SC_Info>
      <router-link :to="authorPath" class="avatar" :aria-label="artist">
        <Avatar :src="avatar" :alt="artist" :fallback-text="artist" :size="32" />
      </router-link>
      <SC_Text>
        <router-link v-slot="{ href }" :to="to" custom>
          <SC_Title :href="href" :title="title" @click="onOpen">
            {{ title || t('media.untitled') }}
          </SC_Title>
        </router-link>
        <router-link :to="authorPath" class="author">{{ artist }}</router-link>
        <SC_Meta>{{ meta }}</SC_Meta>
      </SC_Text>
      <MediaItemMenu :post="post" />
    </SC_Info>
  </SC_Card>
</template>

<script setup lang="ts">
// Карточка ролика в сетке раздела «Видео», профиля и плейлиста: превью,
// длительность, название, автор, просмотры и дата. Нажатие открывает окно
// поста, где ролик сразу играет, — или, если задан `@play`, запускает очередь.

import { useI18n } from 'vue-i18n'
import { PlayCircleOutlined } from '@/components/icons'
import Avatar from '@/components/avatar/avatar.vue'
import { useVideoTile } from '@/features/media/use-video-tile'
import { useModalStore } from '@/stores/modal-store'
import type { MediaInfo } from '@/services/media/media-info'
import type { AdaptedPost } from '@/types/adapted-post'
import MediaItemMenu from '../media-item-menu/media-item-menu.vue'
import {
  SC_Badge,
  SC_Card,
  SC_Duration,
  SC_Info,
  SC_Meta,
  SC_Text,
  SC_ThumbFallback,
  SC_ThumbLink,
  SC_Title,
} from './video-card.styled'

const props = defineProps<{
  post: AdaptedPost
  info?: MediaInfo | null
  /** Сейчас играет (в очереди). */
  current?: boolean
  /** Подпись поверх превью: «Публикуется», номер в плейлисте. */
  badge?: string
  /** Нажатие запускает очередь (`@play`), а не просто открывает пост. */
  playable?: boolean
}>()

const emit = defineEmits<{ play: [] }>()

const { t } = useI18n()
const modalStore = useModalStore()

const {
  to,
  title,
  artist,
  thumbSrc,
  onThumbError,
  portrait,
  onThumbLoad,
  duration,
  avatar,
  authorPath,
  meta,
} = useVideoTile(props)
/**
 * Модификаторы — как у ссылки (новая вкладка); обычный клик — очередь, если её
 * ждут, иначе окно поста: ролик играет сразу, под ним текст и комментарии.
 */
function onOpen(e: MouseEvent): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
  e.preventDefault()
  // Родитель запустит очередь и сам откроет пост.
  if (props.playable) emit('play')
  else {
    // Окно поста принимает и адаптированный пост ленты (как post-embed), тип у него сырой.
    modalStore.openPostModal(
      props.post as unknown as Parameters<typeof modalStore.openPostModal>[0],
      { autoplay: true }
    )
  }
}
</script>
