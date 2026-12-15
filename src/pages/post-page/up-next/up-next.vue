<template>
  <SC_UpNext data-testid="up-next">
    <SC_Countdown v-if="countdown !== null" role="status">
      <span>{{ t('media.nextIn', { n: countdown }) }}</span>
      <strong>{{ following?.title || t('media.untitled') }}</strong>
      <Button size="small" type="primary" @click="goNext">{{ t('media.playNow') }}</Button>
      <Button size="small" @click="cancel">{{ t('media.cancel') }}</Button>
    </SC_Countdown>

    <SC_Head>
      <div class="titles">
        <span class="label">{{ t('media.upNext') }}</span>
        <router-link
          v-if="queue.source?.path"
          :to="queue.source.path"
          class="source"
          :title="t('media.openPlaylist')"
          data-testid="up-next-source"
          >{{ queue.source.title }}</router-link
        >
        <span v-else class="source">{{ queue.source?.title }}</span>
      </div>
      <SC_HeadButton
        type="button"
        :aria-label="t('media.previous')"
        :disabled="!queue.hasPrevious"
        @click="previous"
      >
        <SkipBackIcon />
      </SC_HeadButton>
      <SC_HeadButton
        type="button"
        :aria-label="t('media.next')"
        :disabled="!queue.hasNext"
        @click="goNext"
      >
        <SkipForwardIcon />
      </SC_HeadButton>
      <SC_HeadButton
        type="button"
        :class="{ on: queue.shuffle }"
        :aria-pressed="queue.shuffle"
        :aria-label="t('media.shuffle')"
        @click="queue.toggleShuffle()"
      >
        <ShuffleIcon />
      </SC_HeadButton>
      <SC_HeadButton
        type="button"
        :class="{ on: queue.repeat !== 'off' }"
        :aria-label="
          t(
            queue.repeat === 'one'
              ? 'media.repeatOne'
              : queue.repeat === 'all'
                ? 'media.repeatAll'
                : 'media.repeatOff'
          )
        "
        @click="queue.cycleRepeat()"
      >
        <RepeatOneIcon v-if="queue.repeat === 'one'" />
        <RepeatIcon v-else />
      </SC_HeadButton>
      <!-- Закрыть очередь — через меню: крестик рядом с «Далее» нажимали случайно. -->
      <Dropdown :trigger="['click']" placement="bottomRight">
        <SC_HeadButton type="button" :aria-label="t('media.more')" data-testid="up-next-more">
          <MoreOutlined />
        </SC_HeadButton>
        <template #overlay>
          <Menu :items="moreItems" @click="onMore" />
        </template>
      </Dropdown>
    </SC_Head>

    <SC_List>
      <li v-for="index in queue.order" :key="queue.items[index]?.id ?? index">
        <SC_Row
          v-if="queue.items[index]"
          type="button"
          :class="{ current: index === queue.currentIndex }"
          @click="jump(index)"
        >
          <span class="cover">
            <img
              v-if="queue.items[index]!.cover"
              :src="queue.items[index]!.cover!"
              alt=""
              loading="lazy"
            />
          </span>
          <span class="text">
            <span class="title">{{ queue.items[index]!.title || t('media.untitled') }}</span>
            <span class="artist">{{ queue.items[index]!.artist }}</span>
          </span>
          <span class="duration">{{ formatDuration(queue.items[index]!.duration) }}</span>
        </SC_Row>
      </li>
    </SC_List>
  </SC_UpNext>
</template>

<script setup lang="ts">
// «Далее» на странице поста: очередь роликов (плейлист, «Сохранённые»),
// следующий по концу ролика — через 5 секунд, которые можно отменить.

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import Dropdown from '@/components/dropdown'
import Menu from '@/components/menu'
import Button from '@/components/button'
import {
  CloseOutlined,
  MoreOutlined,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from '@/components/icons'
import { useUpNext } from '@/features/media/use-up-next'
import { formatDuration } from '@/services/media/media-post'
import { playlistMenuItems } from '@/b-components/media/mini-player/playlist-menu'
import { SC_Countdown, SC_Head, SC_HeadButton, SC_List, SC_Row, SC_UpNext } from './up-next.styled'

const { t } = useI18n()
const router = useRouter()
const { queue, previous, jump, countdown, following, onEnded, goNext, cancel, close } = useUpNext()

/** Меню «⋯»: открыть плейлист, откуда очередь, и закрыть её. */
const moreItems = computed(() =>
  playlistMenuItems({
    openLabel: queue.source?.path ? t('media.openPlaylist') : null,
    closeLabel: t('media.closeQueue'),
    closeIcon: CloseOutlined,
  })
)

function onMore({ key }: { key: string | number }): void {
  if (key === 'open' && queue.source?.path) void router.push(queue.source.path)
  else if (key === 'close') close()
}

defineExpose({ onEnded, cancel })
</script>
