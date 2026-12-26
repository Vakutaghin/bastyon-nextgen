import { expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import { rrcAddress, useRrcStore } from './rrc-store'
const call = vi.hoisted(() => vi.fn())
const node = reactive({ status: 'running', identityHash: 'ab'.repeat(16), profile: 'A' })
vi.mock('./reticulum-store', () => ({ useReticulumStore: () => node }))
vi.mock('./mesh-chat-store', () => ({ useMeshChatStore: () => ({ ensureRrcDialog: vi.fn() }) }))
vi.mock('../reticulum/rns-api', () => ({ nomadRequest: call }))
const hash = '12'.repeat(16)
it('parses hub links and refuses foreign destinations', () => {
  for (const link of ['rrc@/' + hash + '/lab', 'rrc://' + hash + ':rrc.hub/#LAB', hash + '/lab'])
    expect(rrcAddress(link)).toEqual({ hub: hash, room: 'lab' })
  for (const link of [
    'rrc://' + hash + ':lxmf.delivery/lab',
    'rrc://' + hash + '/a/b',
    hash.slice(2),
  ])
    expect(rrcAddress(link)).toBeNull()
})
it('restores opted-in rooms, forgets keys, isolates profiles and respects disconnect', async () => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  const store = useRrcStore()
  const key = 'BST_RNS_RRC_A'
  try {
    const events: unknown[] = []
    let fail = false
    call.mockImplementation(async (_, op, args) => {
      if (op === 'send' && args.kind === 10) events.push({ kind: 11, room: args.room })
      if (op === 'poll') {
        if (fail) throw Error('closed')
        return { events: events.splice(0) }
      }
      return {}
    })
    const tick = () => vi.advanceTimersByTimeAsync(1200)
    await store.connect(hash, 'test', true, 'lab', 'sensitive')
    await store.join(store.hubs[0]!, 'other')
    await tick()
    expect(store.hubs[0]?.joined).toEqual(['lab', 'other'])
    expect(localStorage.getItem(key)).not.toContain('sensitive')
    fail = true
    await tick()
    expect(store.hubs[0]?.online).toBe(false)
    fail = false
    await vi.advanceTimersByTimeAsync(18000)
    expect(store.hubs[0]?.joined).toEqual(['lab', 'other'])
    expect(
      call.mock.calls.filter(([, op, a]) => op === 'send' && a.text === 'sensitive')
    ).toHaveLength(1)
    await store.leave(store.hubs[0]!, 'lab')
    node.status = 'idle'
    node.profile = 'B'
    node.status = 'running'
    expect(store.hubs).toHaveLength(0)
    node.status = 'idle'
    node.profile = 'A'
    node.status = 'running'
    await tick()
    await tick()
    expect(store.hubs[0]?.joined).toEqual(['other'])
    await store.disconnect(store.hubs[0]!)
    call.mockClear()
    await vi.advanceTimersByTimeAsync(24000)
    expect(call).not.toHaveBeenCalled()
  } finally {
    localStorage.removeItem(key)
    store.$dispose()
    vi.useRealTimers()
  }
})
