import { ref, computed, watch, type ShallowRef } from 'vue'
import type Hls from 'hls.js'
import { t } from '@/i18n'
import {
  levelForQuality,
  levelQuality,
  preferredQuality,
  qualityLabel,
  setPreferredQuality,
} from '@/services/media/video-quality'

export type MenuScreen = 'main' | 'quality' | 'speed' | 'stats'
export function useVideoQuality(hls: ShallowRef<Hls | null>) {
  // Состояние для управления качеством видео
  const isQualityMenuOpen = ref(false)
  const availableQualityLevels = ref<Array<{ index: number; height: number; label: string }>>([])
  const currentQualityLevel = ref<number | null>(null)
  /**
   * Качество подбирает сам плеер — пункт «Авто», как у YouTube. Раньше в меню
   * были только конкретные качества: выбрав одно, вернуть автоподбор было нельзя.
   */
  const isAutoQuality = ref(preferredQuality.value === null)

  // Состояние для текущего экрана меню (main, quality, speed)
  const currentMenuScreen = ref<MenuScreen>('main')

  /**
   * Обновляет список доступных уровней качества
   */
  const updateQualityLevels = () => {
    if (!hls.value || !hls.value.levels || hls.value.levels.length === 0) {
      availableQualityLevels.value = []
      return
    }

    const levels = hls.value.levels.map((level, index) => ({
      index,
      height: levelQuality(level),
      label: qualityLabel(level),
    }))

    // Сортируем по высоте (от большего к меньшему)
    levels.sort((a, b) => b.height - a.height)

    availableQualityLevels.value = levels

    // Устанавливаем текущий уровень качества
    if (hls.value.currentLevel !== null && hls.value.currentLevel !== undefined) {
      currentQualityLevel.value = hls.value.currentLevel
    } else {
      currentQualityLevel.value = hls.value.firstLevel
    }
  }

  /**
   * Качество, выбранное в этом или другом плеере. До первого куска (`start`) —
   * ещё и стартовым: иначе плеер сперва качал бы плейлист и кусок того уровня,
   * который выбрал сам, а у многочасового ролика один плейлист — полмегабайта.
   */
  const applyPreferredQuality = (instance: Hls, start = false): void => {
    const quality = preferredQuality.value
    isAutoQuality.value = quality === null
    if (quality === null) {
      if (instance.manualLevel !== -1) instance.loadLevel = -1
      return
    }
    const index = levelForQuality(instance.levels ?? [], quality)
    if (index === -1) return
    currentQualityLevel.value = index
    if (instance.manualLevel === index) return
    if (start) instance.startLevel = index
    instance.loadLevel = index
  }

  /** Переключает качество видео; `-1` — «Авто». Помнится и для других роликов. */
  const setQualityLevel = (levelIndex: number) => {
    if (!hls.value) return

    hls.value.currentLevel = levelIndex
    isAutoQuality.value = levelIndex === -1
    if (levelIndex !== -1) currentQualityLevel.value = levelIndex
    const level = hls.value.levels?.[levelIndex]
    setPreferredQuality(level ? levelQuality(level) : null)
    closeQualityMenu()
  }

  // Качество сменили в другом плеере — следующие куски этого будут такими же.
  watch(preferredQuality, () => {
    if (hls.value) applyPreferredQuality(hls.value as Hls)
  })

  /**
   * Открывает и закрывает меню настроек. Клик мимо меню и Esc закрывают его
   * сами (player-settings, горячие клавиши).
   */
  const toggleQualityMenu = () => {
    isQualityMenuOpen.value = !isQualityMenuOpen.value
    currentMenuScreen.value = 'main'
  }

  const closeQualityMenu = () => {
    isQualityMenuOpen.value = false
    currentMenuScreen.value = 'main'
  }

  /**
   * Получает текущую метку качества
   */
  const getCurrentQualityLabel = computed(() => {
    const auto = t('videoMsg.qualityAuto')
    const level =
      currentQualityLevel.value !== null && hls.value?.levels
        ? hls.value.levels[currentQualityLevel.value]
        : undefined
    const label = level ? qualityLabel(level) : null
    // «Авто (720p)» — что плеер выбрал сам, как у YouTube.
    if (isAutoQuality.value) return label ? `${auto} (${label})` : auto
    return label ?? auto
  })

  function resetQuality() {
    closeQualityMenu()
    availableQualityLevels.value = []
    currentQualityLevel.value = null
    isAutoQuality.value = preferredQuality.value === null
  }
  function onManifest(instance: Hls) {
    if (hls.value !== instance) return
    updateQualityLevels()
    applyPreferredQuality(instance, true)
  }
  return {
    isQualityMenuOpen,
    availableQualityLevels,
    currentQualityLevel,
    isAutoQuality,
    currentMenuScreen,
    setQualityLevel,
    toggleQualityMenu,
    closeQualityMenu,
    getCurrentQualityLabel,
    resetQuality,
    onManifest,
  }
}
