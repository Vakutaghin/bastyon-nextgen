<script setup lang="ts">
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { useI18n } from 'vue-i18n'
import {
  Gauge,
  Check,
  Square,
  SquareCheck,
  ChevronLeft,
  Activity,
  SlidersHorizontal,
  Keyboard,
  ChevronRight,
} from '@lucide/vue'
import { layerRoot } from '@/services/layers/layer-root'
import { usePlayerMenu } from '@/features/media/player/composables/use-player-menu'
import { computed } from 'vue'
import type { Player } from './use-player'
import { SC_Settings, SC_Shade } from './menu.styled'
import TrafficDetails from './traffic-details.vue'

const { t } = useI18n()
const prefs = useAppPreferencesStore()
const props = defineProps<{ player: Player; compact: boolean }>()
defineEmits<{ volume: [event: Event] }>()
const p = props.player
const target = layerRoot()
const { rateLabel, setPanel, onMenuKeydown } = usePlayerMenu(
  {
    get open() {
      return p.isQualityMenuOpen
    },
    get touch() {
      return p.touchUi
    },
    get fullscreen() {
      return p.isFullscreen
    },
    get screen() {
      return p.currentMenuScreen
    },
    playerRoot: p.containerElement,
  },
  p.closeQualityMenu
)
const title = computed(() =>
  p.currentMenuScreen === 'stats'
    ? 'videoTraffic.title'
    : p.currentMenuScreen === 'quality'
      ? 'videoPlayer.quality'
      : 'videoPlayer.speed'
)
function help() {
  p.closeQualityMenu()
  p.toggleHotkeysHelp()
}
</script>

<template>
  <Teleport :to="target" :disabled="p.isFullscreen">
    <template v-if="p.isQualityMenuOpen">
      <SC_Shade v-if="p.touchUi" data-player-control @click.stop="p.closeQualityMenu" />
      <SC_Settings
        role="menu"
        data-player-control
        data-testid="player-settings"
        :ref="setPanel"
        :class="{ sheet: p.touchUi, inside: p.isFullscreen }"
        :aria-label="t('videoPlayer.settings')"
        @mousedown.prevent
        @click.stop
        @keydown="onMenuKeydown"
      >
        <template v-if="p.currentMenuScreen === 'main'">
          <button
            v-if="p.availableQualityLevels.length"
            type="button"
            role="menuitem"
            @click="p.handleMenuScreen('quality')"
          >
            <SlidersHorizontal :size="18" />{{ t('videoPlayer.quality')
            }}<b>{{ p.getCurrentQualityLabel }}</b
            ><ChevronRight :size="16" />
          </button>
          <button type="button" role="menuitem" @click="p.handleMenuScreen('speed')">
            <Gauge :size="18" />{{ t('videoPlayer.speed') }}<b>{{ rateLabel(p.playbackRate) }}</b
            ><ChevronRight :size="16" />
          </button>
          <button type="button" role="menuitem" @click="p.handleMenuScreen('stats')">
            <Activity :size="18" />{{ t('videoTraffic.title') }}<ChevronRight :size="16" />
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            :aria-checked="prefs.alwaysShowVideoControls"
            @click="prefs.set('alwaysShowVideoControls', !prefs.alwaysShowVideoControls)"
          >
            {{ t('videoPlayer.alwaysShowControls') }}
            <component
              :is="prefs.alwaysShowVideoControls ? SquareCheck : Square"
              :size="20"
              aria-hidden="true"
            />
          </button>
          <label v-if="compact && !p.touchUi" @mousedown.stop
            >{{ t('videoPlayer.volume')
            }}<input
              type="range"
              :value="Math.round(p.volume * 100)"
              @input="$emit('volume', $event)"
              @keydown.stop
          /></label>
          <button v-if="!p.touchUi" type="button" role="menuitem" @click="help">
            <Keyboard :size="18" />{{ t('videoPlayer.hotkeysTitle') }}
          </button>
        </template>
        <template v-else>
          <button type="button" class="back" role="menuitem" @click="p.handleMenuScreen('main')">
            <ChevronLeft :size="20" />{{ t(title) }}
          </button>
          <template v-if="p.currentMenuScreen === 'quality'">
            <button
              v-for="level in p.availableQualityLevels"
              :key="level.index"
              role="menuitemradio"
              type="button"
              :aria-checked="!p.isAutoQuality && p.currentQualityLevel === level.index"
              @click="p.setQualityLevel(level.index)"
            >
              {{ level.label }}<Check :size="18" />
            </button>
            <button
              type="button"
              role="menuitemradio"
              :aria-checked="p.isAutoQuality"
              @click="p.setQualityLevel(-1)"
            >
              {{ t('videoMsg.qualityAuto') }}<Check :size="18" />
            </button>
          </template>
          <TrafficDetails v-else-if="p.currentMenuScreen === 'stats'" :traffic="p.traffic" />
          <template v-else>
            <button
              v-for="rate in p.availablePlaybackRates"
              :key="rate"
              type="button"
              role="menuitemradio"
              :aria-checked="p.playbackRate === rate"
              @click="p.handleSelectRate(rate)"
            >
              {{ rateLabel(rate) }}<Check :size="18" />
            </button>
          </template>
        </template>
      </SC_Settings>
    </template>
  </Teleport>
</template>
