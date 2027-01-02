<template>
  <!-- И меню, и лист — поверх страницы: в низком ролике (канал в виджете чата,
       плеер, уехавший под шапку) меню целиком не помещалось, а теперь встаёт
       там, где есть место. Во весь экран — внутри плеера: вне полноэкранного
       элемента их не видно. -->
  <UiPortal :disabled="fullscreen">
    <template v-if="open">
      <SC_SettingsBackdrop v-if="touch" data-player-control @click="emit('close')" />
      <component
        :is="touch ? SC_SettingsSheet : SC_SettingsMenu"
        :key="fullscreen ? 'inside' : 'over'"
        :ref="setPanel"
        :class="{ 'settings-sheet': touch }"
        role="menu"
        data-player-control
        data-testid="player-settings"
        @mousedown.prevent
        @click.stop
        @keydown="onMenuKeydown"
      >
        <template v-if="screen === 'main'">
          <SC_MenuItem
            v-if="qualityLevels.length > 0"
            type="button"
            role="menuitem"
            @click="emit('screen', 'quality')"
          >
            <TuneIcon />
            <SC_MenuLabel>{{ t('videoPlayer.quality') }}</SC_MenuLabel>
            <SC_MenuValue>{{ qualityLabel }}<ChevronRightIcon /></SC_MenuValue>
          </SC_MenuItem>
          <SC_MenuItem type="button" role="menuitem" @click="emit('screen', 'speed')">
            <SpeedIcon />
            <SC_MenuLabel>{{ t('videoPlayer.speed') }}</SC_MenuLabel>
            <SC_MenuValue>{{ rateLabel(currentRate) }}<ChevronRightIcon /></SC_MenuValue>
          </SC_MenuItem>
          <SC_MenuItem type="button" role="menuitem" @click="emit('screen', 'stats')">
            <SC_MenuLabel>{{ t('videoTraffic.title') }}</SC_MenuLabel>
            <ChevronRightIcon />
          </SC_MenuItem>
          <SC_MenuItem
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
          </SC_MenuItem>
        </template>

        <template v-else-if="screen === 'quality'">
          <SC_MenuHeader type="button" @click="emit('screen', 'main')">
            <ChevronLeftIcon />
            <span>{{ t('videoPlayer.quality') }}</span>
          </SC_MenuHeader>
          <SC_MenuItem
            v-for="level in qualityLevels"
            :key="level.index"
            type="button"
            role="menuitemradio"
            :aria-checked="!autoQuality && currentQuality === level.index"
            @click="emit('quality', level.index)"
          >
            <SC_MenuCheck
              ><CheckIcon v-if="!autoQuality && currentQuality === level.index"
            /></SC_MenuCheck>
            <SC_MenuLabel>{{ level.label }}</SC_MenuLabel>
          </SC_MenuItem>
          <SC_MenuItem
            type="button"
            role="menuitemradio"
            :aria-checked="autoQuality"
            @click="emit('quality', -1)"
          >
            <SC_MenuCheck><CheckIcon v-if="autoQuality" /></SC_MenuCheck>
            <SC_MenuLabel>{{ t('videoMsg.qualityAuto') }}</SC_MenuLabel>
          </SC_MenuItem>
        </template>

        <template v-else-if="screen === 'stats'">
          <SC_MenuHeader type="button" @click="emit('screen', 'main')">
            <ChevronLeftIcon /><span>{{ t('videoTraffic.title') }}</span>
          </SC_MenuHeader>
          <PlayerTraffic :traffic="traffic" />
        </template>
        <template v-else>
          <SC_MenuHeader type="button" @click="emit('screen', 'main')">
            <ChevronLeftIcon />
            <span>{{ t('videoPlayer.speed') }}</span>
          </SC_MenuHeader>
          <SC_MenuItem
            v-for="rate in rates"
            :key="rate"
            type="button"
            role="menuitemradio"
            :aria-checked="currentRate === rate"
            @click="emit('rate', rate)"
          >
            <SC_MenuCheck><CheckIcon v-if="currentRate === rate" /></SC_MenuCheck>
            <SC_MenuLabel>{{ rateLabel(rate) }}</SC_MenuLabel>
          </SC_MenuItem>
        </template>
      </component>
    </template>
  </UiPortal>
</template>

<script setup lang="ts">
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { Square, SquareCheck } from '@lucide/vue'
import PlayerTraffic from './player-traffic.vue'
import type { VideoTraffic } from '@/features/media/player/services/video-traffic'
import { useI18n } from 'vue-i18n'
import { usePlayerMenu } from '@/features/media/player/composables/use-player-menu'
import type { MenuScreen as Screen } from '@/features/media/player/composables/use-video-quality'
import UiPortal from '@/components/ui-core/ui-portal.vue'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, SpeedIcon, TuneIcon } from './player-icons'
import {
  SC_SettingsMenu,
  SC_SettingsBackdrop,
  SC_SettingsSheet,
  SC_MenuItem,
  SC_MenuLabel,
  SC_MenuValue,
  SC_MenuHeader,
  SC_MenuCheck,
} from '../styled'

const prefs = useAppPreferencesStore()
const props = defineProps<{
  traffic: VideoTraffic
  open: boolean
  touch: boolean
  fullscreen: boolean
  screen: Screen
  qualityLevels: Array<{ index: number; label: string }>
  currentQuality: number | null
  autoQuality: boolean
  /** Строка главного меню: «Авто (720p)», «480p». */
  qualityLabel: string
  rates: number[]
  currentRate: number
  /** Корень плеера: в нём шестерёнка, от которой открыто меню. */
  playerRoot?: () => HTMLElement | null
}>()

const emit = defineEmits<{
  (e: 'screen', screen: Screen): void
  (e: 'quality', index: number): void
  (e: 'rate', rate: number): void
  (e: 'close'): void
}>()

const { t } = useI18n()
const { rateLabel, setPanel, onMenuKeydown } = usePlayerMenu(props, () => emit('close'))
</script>
