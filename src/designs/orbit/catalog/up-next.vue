<script setup lang="ts">
import { computed, watch, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { SkipBack, SkipForward, Shuffle, Repeat, Repeat1, Ellipsis, CirclePlay } from '@lucide/vue'
import { useUpNext } from '@/features/media/use-up-next'
import { formatDuration } from '@/services/media/media-post'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
import { SC_Tracks } from '../mini-player/styled'
import { SC_Next } from './styled'
const { t } = useI18n()
const router = useRouter()
const { queue, previous, jump, countdown, following, onEnded, goNext, cancel, close } = useUpNext()
const more = computed(() => [
  ...(queue.source?.path ? [{ id: 'open', label: t('media.openPlaylist') }] : []),
  { id: 'close', label: t('media.closeQueue') },
])
const repeat = computed(() =>
  t(
    queue.repeat === 'one'
      ? 'media.repeatOne'
      : queue.repeat === 'all'
        ? 'media.repeatAll'
        : 'media.repeatOff'
  )
)
function select(id: string) {
  if (id === 'close') close()
  if (id === 'open' && queue.source?.path) void router.push(queue.source.path)
}
const rows = useTemplateRef<HTMLElement>('rows')
watch(
  [rows, () => queue.position, () => queue.shuffle],
  () => {
    const list = rows.value
    const current = list?.querySelector<HTMLElement>('[aria-current]')
    if (list && current) list.scrollTop = Math.max(0, current.offsetTop - list.clientHeight / 3)
  },
  { flush: 'post' }
)
defineExpose({ onEnded, cancel })
</script>
<template>
  <SC_Next data-testid="up-next">
    <div v-if="countdown !== null" class="countdown" role="status">
      <span
        >{{ t('media.nextIn', { n: countdown }) }}
        <strong>{{ following?.title || t('media.untitled') }}</strong></span
      >
      <OrbitButton @click="goNext">{{ t('media.playNow') }}</OrbitButton>
      <OrbitButton variant="soft" @click="cancel">{{ t('media.cancel') }}</OrbitButton>
    </div>
    <div class="head">
      <div>
        <strong>{{ t('media.upNext') }}</strong>
        <router-link
          v-if="queue.source?.path"
          data-testid="up-next-source"
          :to="queue.source.path"
          :title="t('media.openPlaylist')"
          >{{ queue.source.title }}</router-link
        >
        <small v-else>{{ queue.source?.title }}</small>
      </div>
      <div class="buttons">
        <OrbitButton
          variant="ghost"
          :disabled="!queue.hasPrevious"
          :icon-label="t('media.previous')"
          @click="previous"
          ><SkipBack :size="18"
        /></OrbitButton>
        <OrbitButton
          variant="ghost"
          :disabled="!queue.hasNext"
          :icon-label="t('media.next')"
          @click="goNext"
          ><SkipForward :size="18"
        /></OrbitButton>
        <OrbitButton
          :variant="queue.shuffle ? 'soft' : 'ghost'"
          :aria-pressed="queue.shuffle"
          :icon-label="t('media.shuffle')"
          @click="queue.toggleShuffle()"
          ><Shuffle :size="18"
        /></OrbitButton>
        <OrbitButton
          :variant="queue.repeat === 'off' ? 'ghost' : 'soft'"
          :icon-label="repeat"
          :title="repeat"
          @click="queue.cycleRepeat()"
          ><component :is="queue.repeat === 'one' ? Repeat1 : Repeat" :size="19"
        /></OrbitButton>
        <OrbitMenu :label="t('media.more')" :items="more" compact @select="select"
          ><Ellipsis :size="19"
        /></OrbitMenu>
      </div>
    </div>
    <SC_Tracks>
      <ol ref="rows">
        <li v-for="(index, n) in queue.order" :key="index">
          <button
            v-if="queue.items[index]"
            type="button"
            :aria-current="index === queue.currentIndex ? 'true' : undefined"
            @click="jump(index)"
          >
            <CirclePlay v-if="index === queue.currentIndex" :size="18" /><span v-else>{{
              n + 1
            }}</span>
            <span class="track"
              >{{ queue.items[index]!.title || t('media.untitled')
              }}<small>{{ queue.items[index]!.artist }}</small></span
            >
            <time>{{ formatDuration(queue.items[index]!.duration) }}</time>
          </button>
        </li>
      </ol>
    </SC_Tracks>
  </SC_Next>
</template>
