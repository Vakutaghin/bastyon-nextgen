import { afterEach, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { handleBack } from '@/composables/use-back-button'
import { openLayers } from '@/services/layer-stack'
import OrbitDialog from './orbit-dialog.vue'

const instances: VueWrapper[] = []

function dialog(persistent = false) {
  const instance = mount(OrbitDialog, {
    attachTo: document.body,
    global: {
      provide: { theme: {} },
      plugins: [
        createI18n({
          legacy: false,
          locale: 'ru',
          messages: { ru: { common: { close: 'Закрыть' } } },
        }),
      ],
    },
    props: { title: 'Окно', open: true, persistent },
  })
  instances.push(instance)
  return instance
}

afterEach(() => {
  for (const instance of instances.splice(0).reverse()) instance.unmount()
  document.body.innerHTML = ''
  expect(openLayers()).toHaveLength(0)
  expect(handleBack()).toBe(false)
  expect(document.documentElement.classList.contains('ui-scroll-locked')).toBe(false)
})

it('закрытие верхнего окна возвращает фокус и сохраняет блокировку прокрутки нижнего', async () => {
  const parent = dialog()
  await nextTick()
  const button = document.querySelector('button')!
  button.focus()
  const child = dialog()
  await nextTick()
  const [lower, upper] = openLayers()
  expect(upper!.zIndex).toBeGreaterThan(lower!.zIndex)
  expect(handleBack()).toBe(true)
  expect(child.emitted('update:open')).toEqual([[false]])
  await child.setProps({ open: false })
  expect(parent.emitted('update:open')).toBeUndefined()
  expect(document.activeElement).toBe(button)
  expect(document.documentElement.classList.contains('ui-scroll-locked')).toBe(true)
})

it('обязательное подтверждение поглощает Escape и Back, пока открыто', async () => {
  const parent = dialog()
  await nextTick()
  const child = dialog(true)
  await nextTick()
  const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
  document.dispatchEvent(escape)
  expect(escape.defaultPrevented).toBe(true)
  expect(handleBack()).toBe(true)
  expect(parent.emitted('update:open')).toBeUndefined()
  expect(child.emitted('update:open')).toBeUndefined()
  await child.setProps({ open: false })
  expect(handleBack()).toBe(true)
  expect(parent.emitted('update:open')).toEqual([[false]])
})
