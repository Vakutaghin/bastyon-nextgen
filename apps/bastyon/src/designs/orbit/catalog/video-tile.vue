<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Play } from '@lucide/vue'
import type { AdaptedPost } from '@/types/adapted-post'
import type { MediaInfo } from '@/services/media/media-info'
import { useVideoTile } from '@/features/media/use-video-tile'
import AccountSummary from '../controls/account-summary.vue'
import MediaMenu from './media-menu.vue'
import { SC_Tile } from './styled'
const props = defineProps<{ post: AdaptedPost; info?: MediaInfo; current?: boolean }>()
const emit = defineEmits<{ open: []; login: []; start: [] }>()
const { t } = useI18n()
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
function open(event: MouseEvent) {
  if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  event.preventDefault()
  emit('open')
}
</script>
<template>
  <SC_Tile data-testid="video-card" :class="{ current }">
    <router-link v-slot="{ href }" :to="to" custom>
      <a class="poster" :href="href" :aria-label="title || t('media.untitled')" @click="open">
        <img
          v-if="thumbSrc"
          :src="thumbSrc"
          loading="lazy"
          referrerpolicy="no-referrer"
          alt=""
          :class="{ portrait }"
          @load="onThumbLoad"
          @error="onThumbError"
        />
        <Play :size="42" />
        <time v-if="duration">{{ duration }}</time>
      </a>
      <div class="heading">
        <a :href="href" :title="title" @click="open">{{ title || t('media.untitled') }}</a>
        <MediaMenu :post="post" playable @login="emit('login')" @start="emit('start')" />
      </div>
    </router-link>
    <router-link :to="authorPath" class="author">
      <AccountSummary :title="artist" :image="avatar" :detail="meta" />
    </router-link>
  </SC_Tile>
</template>
