/**
 * Инициализация Capacitor: статус-бар, splash, клавиатура.
 * Вызывается из src/main.js после монтирования приложения.
 * На web-сборке Capacitor.isNativePlatform() === false и функция выходит сразу,
 * нативные плагины подгружаются динамически только под мобильным WebView.
 */

import { watch } from 'vue'
import { useTheme } from '@/composables/use-theme'
import { Capacitor } from '@capacitor/core'
import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import { postSelectionAction } from './post-selection'

export async function initCapacitor(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    document.documentElement.setAttribute('data-platform', 'web')
    return
  }

  const platform = Capacitor.getPlatform()
  if (platform === 'android') {
    Object.assign(window, {
      bastyonSelectToEnd(apply: boolean) {
        const label = postSelectionAction(apply, t('postCard.selectToEnd'))
        // Changing a selection from JS can dismiss Android's floating toolbar.
        if (apply && label) appToast.info({ message: t('postCard.selectionHint'), duration: 3 })
        return label
      },
    })
  }
  document.documentElement.setAttribute('data-platform', platform)
  document.documentElement.setAttribute('data-native', 'true')

  const [statusBarMod, splashMod, keyboardMod] = await Promise.all([
    import('@capacitor/status-bar').catch((e) => {
      console.warn('[capacitor] @capacitor/status-bar load failed', e)
      return null
    }),
    import('@capacitor/splash-screen').catch((e) => {
      console.warn('[capacitor] @capacitor/splash-screen load failed', e)
      return null
    }),
    import('@capacitor/keyboard').catch((e) => {
      console.warn('[capacitor] @capacitor/keyboard load failed', e)
      return null
    }),
  ])

  if (statusBarMod) {
    // Под прозрачной системной панелью виден фон активного дизайна.
    // Style.Dark означает светлые значки на темном фоне.
    watch(
      useTheme().isDark,
      async (dark) => {
        try {
          await statusBarMod.StatusBar.setStyle({
            style: dark ? statusBarMod.Style.Dark : statusBarMod.Style.Light,
          })
        } catch (e) {
          console.warn('[capacitor] StatusBar setup failed', e)
        }
      },
      { immediate: true }
    )
  }

  if (splashMod) {
    try {
      await splashMod.SplashScreen.hide()
    } catch (e) {
      console.warn('[capacitor] SplashScreen.hide failed', e)
    }
  }

  // «Назад» — в use-back-button (стопка обработчиков). Второй слушатель здесь
  // листал историю вдобавок к нему, а на первой странице закрывал приложение,
  // даже когда «Назад» закрывал чат.

  if (keyboardMod) {
    keyboardMod.Keyboard.addListener('keyboardWillShow', (info) => {
      document.body.classList.add('keyboard-open')
      document.documentElement.style.setProperty('--keyboard-height', `${info.keyboardHeight}px`)
    })
    keyboardMod.Keyboard.addListener('keyboardWillHide', () => {
      document.body.classList.remove('keyboard-open')
      document.documentElement.style.setProperty('--keyboard-height', '0px')
    })
  }
}
