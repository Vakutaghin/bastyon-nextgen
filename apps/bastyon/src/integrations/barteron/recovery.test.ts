import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { memStorage } from '@/blockchain/storage/vault/test-mem-storage'
import { protectOperation } from '@/features/navigation/reload-guard'
import { canRecoverOnWeb } from './recovery'

const owner = 'PExample'
const key = 'BST_MINIAPP_ACTIONS_' + owner
const action = { owner, id: 'example', application: 'barteron.pocketnet.app', added: Date.now() }

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('localStorage', memStorage())
})
afterEach(() => vi.unstubAllGlobals())

it('checks outstanding operations again after a change in another tab', () => {
  expect(canRecoverOnWeb(owner)).toBe(true)
  localStorage.setItem(key, JSON.stringify([{ ...action, stage: 'unknown' }]))
  expect(canRecoverOnWeb(owner)).toBe(false)
  expect(canRecoverOnWeb('POther')).toBe(true)
  localStorage.setItem(key, JSON.stringify([{ ...action, completed: true }]))
  expect(canRecoverOnWeb(owner)).toBe(true)
  localStorage.setItem(key, 'unreadable')
  expect(canRecoverOnWeb(owner)).toBe(false)
})

it('stays local while a write is in flight or the user is offline', async () => {
  const task = protectOperation(Promise.resolve())
  expect(canRecoverOnWeb(null)).toBe(false)
  await task
  expect(canRecoverOnWeb(null)).toBe(true)
  vi.stubGlobal('navigator', { onLine: false })
  expect(canRecoverOnWeb(null)).toBe(false)
})
