import type { Message } from '../../../types'
import 'fake-indexeddb/auto'
import { it, expect, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useLocalEcho } from '../use-local-echo'
import { createOutbox } from '../outbox'
import { createDecryptionCache } from '../../../services/decryption-cache'
import { clearDialogSnapshots } from '@/stores/message-storage'
import { loadDialogsSnapshot, saveDialogsSnapshot } from '../../messenger-store/dialogs-snapshot'
import { MESSENGER_DIALOGS_PREFIX } from '@/blockchain/constants/storage'

const load = vi.hoisted(() => vi.fn())
vi.mock('@/db/apis/decrypted-messages-api', () => ({ loadAllDecryptedForUser: load }))
const demo = {
  id: 'local',
  chatId: '!room:host',
  senderId: '@alice:host',
  type: 'text',
  text: 'preview-sentinel',
  timestamp: 1,
  read: true,
  status: 'failed',
} as const

it('MSG-03: после сброса опоздавшее чтение не подменяет новый кеш', async () => {
  setActivePinia(createPinia())
  let resume!: (v: unknown) => void
  load
    .mockReturnValueOnce(
      new Promise((ok) => {
        resume = ok
      })
    )
    .mockResolvedValueOnce([])
  const cache = createDecryptionCache()
  const old = cache.hydrate('@alice:host')
  cache.resetInMemory()
  resume([{ eventId: '$old', text: 'demo' }])
  await old
  await cache.hydrate('@bob:host')
  expect(cache.has('$old')).toBe(false)
  expect(load).toHaveBeenCalledTimes(2)
})

it('MSG-05: при отключенном хранении в снимке нет текста', () => {
  const p = createPinia()
  setActivePinia(p)
  p.state.value.appPreferences = { storeDecryptedMessages: false }
  const key = MESSENGER_DIALOGS_PREFIX + 'demo'
  try {
    saveDialogsSnapshot('demo', [
      {
        id: demo.chatId,
        partner: { id: 'test' },
        unreadCount: 0,
        lastMessage: demo,
      } as never,
    ])
    expect(localStorage.getItem(key) || '').not.toContain(demo.text)
  } finally {
    localStorage.removeItem(key)
  }
})

it('MSG-09: позднее подтверждение убирает сохраненную копию', async () => {
  const key = new Uint8Array(32).fill(1)
  const local = { ...demo, id: '~!room:host:demo' }
  const messages = { [demo.chatId]: [local] }
  const outbox = createOutbox(messages)
  await outbox.attach('late', key)
  await outbox.keep(local)
  const before: Record<string, Message[]> = {}
  await createOutbox(before).attach('late', key)
  expect(before[demo.chatId]).toHaveLength(1)
  const crypto = { decryptionCache: { get: () => undefined } }
  const echo = useLocalEcho({ messages, outbox } as never, crypto as never, {} as never)
  await echo.adoptLocalEcho(
    { getId: () => '$real', getRoomId: () => demo.chatId } as never,
    local.id
  )
  expect(local.status).toBe('sent')
  const after: Record<string, Message[]> = {}
  await createOutbox(after).attach('late', key)
  expect(after[demo.chatId] ?? []).toHaveLength(0)
})

it('MSG-10: повторная инициализация аккаунта не теряет текущую запись', async () => {
  const key = new Uint8Array(32).fill(7)
  const outbox = createOutbox({})
  await outbox.attach('demo', key)
  const saving = outbox.keep(demo)
  await outbox.attach('demo', key)
  await saving
  const restored: Record<string, Message[]> = {}
  await createOutbox(restored).attach('demo', key)
  expect(restored[demo.chatId]?.map((m) => m.id)).toEqual([demo.id])
})
it('filters old previews and removes snapshots for every account', () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  for (const id of ['A', 'B'])
    saveDialogsSnapshot(id, [
      { id: '!room', partner: { id: 'peer' }, unreadCount: 1, lastMessage: demo } as never,
    ])
  expect(loadDialogsSnapshot('A')[0]?.lastMessage?.text).toBe(demo.text)
  pinia.state.value.appPreferences = { storeDecryptedMessages: false }
  expect(loadDialogsSnapshot('A')[0]?.lastMessage).toBeUndefined()
  clearDialogSnapshots()
  expect(loadDialogsSnapshot('A')).toEqual([])
  expect(loadDialogsSnapshot('B')).toEqual([])
})
