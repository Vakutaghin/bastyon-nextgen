import { compose, flush, mocks, ME } from './composer-test-fixture'
import { afterEach, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { settingsAPI } from '@/db/apis/settings-api'
import {
  preventReloadWhile,
  protectOperation,
  reloadBlocked,
} from '@/features/navigation/reload-guard'
import { postDraftKey } from './post-draft'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('проверяет живые формы, забывает закрытые и ждет все фоновые записи', async () => {
  const scope = effectScope()
  scope.run(() => preventReloadWhile(() => true))
  expect(reloadBlocked()).toBe(true)
  scope.stop()
  expect(reloadBlocked()).toBe(false)
  let done!: () => void
  const save = protectOperation(
    new Promise<void>((resolve) => {
      done = resolve
    })
  )
  await expect(protectOperation(Promise.reject(new Error('write')))).rejects.toThrow()
  expect(reloadBlocked()).toBe(true)
  done()
  await save
  expect(reloadBlocked()).toBe(false)
})

it('правка не стирает последнюю букву, тег или фото без текста', () => {
  const scope = effectScope()
  try {
    const form = scope.run(() =>
      compose({ mode: 'edit', source: { txid: 'old', message: 'a', tags: ['tag'] } })
    )!
    expect(reloadBlocked()).toBe(false)
    form.onMessageInput('')
    expect(reloadBlocked()).toBe(true)
    form.onMessageInput('a')
    expect(reloadBlocked()).toBe(false)
    form.removeTag('tag')
    expect(reloadBlocked()).toBe(true)
    form.addTag('tag')
    expect(reloadBlocked()).toBe(false)
    mocks.images.value = ['data:image/png;base64,a']
    expect(reloadBlocked()).toBe(true)
  } finally {
    scope.stop()
  }
})

it('дожидается записи картинки без текста, при ошибке защищает до очистки', async () => {
  const scope = effectScope()
  try {
    const form = scope.run(() => compose())!
    await flush()
    vi.useFakeTimers()
    expect(reloadBlocked()).toBe(false)
    mocks.imagesBusy.value = true
    expect(reloadBlocked()).toBe(true)
    mocks.imagesBusy.value = false
    mocks.images.value = ['data:image/png;base64,a']
    expect(reloadBlocked()).toBe(true)
    await vi.advanceTimersByTimeAsync(500)
    expect(reloadBlocked()).toBe(false)
    vi.spyOn(settingsAPI, 'set').mockRejectedValueOnce(new Error('quota'))
    mocks.images.value = ['data:image/png;base64,b']
    await vi.advanceTimersByTimeAsync(500)
    expect(reloadBlocked()).toBe(true)
    form.reset()
    await vi.advanceTimersByTimeAsync(500)
    expect(reloadBlocked()).toBe(false)
    form.onMessageInput('Текст')
    expect(reloadBlocked()).toBe(false)
    localStorage.removeItem(postDraftKey(ME))
    expect(reloadBlocked()).toBe(true)
  } finally {
    scope.stop()
  }
})
