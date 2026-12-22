import { App } from '@capacitor/app'
import type { Router } from 'vue-router'

/** Reuse the interface's Escape handlers, including a busy dialog's close guard. */
export function dismissTopLayer() {
  const layers = document.querySelectorAll<HTMLElement>('[role="dialog"]')
  const layer = layers[layers.length - 1]
  if (!layer) return false
  const focused = document.activeElement
  const target = focused && layer.contains(focused) ? focused : layer
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  return true
}

export function installAndroidBack(router: Router) {
  return App.addListener('backButton', ({ canGoBack }) => {
    if (dismissTopLayer()) return
    if (canGoBack) router.back()
    else if (router.currentRoute.value.name !== 'home') void router.replace({ name: 'home' })
    else void App.minimizeApp()
  })
}
