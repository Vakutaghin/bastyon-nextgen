import { reactive } from 'vue'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useMeshConsent } from './use-mesh-consent'
import type { Message } from '../../types'
import type { MeshBinding } from '@/mesh/binding'

const h = vi.hoisted(() => ({ state: {} as Record<string, string | boolean | number> }))
vi.mock('@/blockchain', () => ({ useAuthStore: () => ({ address: h.state.owner }) }))
vi.mock('@/mesh/store/mesh-routes-store', () => ({
  useMeshRoutesStore: () => ({
    blockedContact: () => h.state.blocked,
    routesFor: () =>
      h.state.forgotten
        ? []
        : [{ binding: { net: 'lxmf', dest: 'abc', key: h.state.key, ts: h.state.ts } }],
    recipients: () => (h.state.withdrawn ? [{ contact: 'bob', net: 'lxmf', kind: 'sent' }] : []),
    routeFor: () => ({ binding: { sig: 'current' } }),
  }),
}))
vi.mock('@/mesh/binding', () => ({ verifyBinding: (b: unknown) => b }))
vi.mock('@/mesh/store/mesh-connection-store', () => ({}))
vi.mock('@/mesh/store/meshtastic-connection-store', () => ({}))
vi.mock('@/mesh/store/reticulum-store', () => ({
  useReticulumStore: () => ({ status: 'running', address: h.state.local }),
}))
vi.mock('@/stores/user-relations-store', () => ({
  useUserRelationsStore: () => ({ isBlocked: () => h.state.social }),
}))
vi.mock('../../services/matrix-service', () => ({
  matrixService: {
    getClient: () => ({ getIgnoredUsers: () => (h.state.ignored ? ['@bob'] : []) }),
    getRoom: () => ({
      getMyMembership: () => h.state.membership,
      getJoinedMembers: () =>
        h.state.group
          ? [{ userId: '@bob' }, { userId: '@me' }, { userId: '@carol' }]
          : [{ userId: '@bob' }, { userId: '@me' }],
    }),
  },
}))
beforeEach(() => {
  h.state = reactive({ owner: 'alice', key: 'public', local: 'self', membership: 'join', ts: 12 })
})
function setup() {
  const send = vi.fn(async (_id: string, _nets: string[], check: () => boolean) =>
    check() ? 'sent' : 'failed'
  )
  const consent = useMeshConsent(
    () => ({ partner: '@bob', contact: 'bob' }),
    () => !h.state.offline,
    send
  )
  const msg = (change: Partial<Message> = {}, binding: Partial<MeshBinding> = {}) =>
    ({
      id: '$new',
      timestamp: Date.now() + 1,
      chatId: 'room',
      senderId: '@bob',
      encrypted: true,
      rawContent: {
        bastyonMesh: [{ net: 'lxmf', sig: 'current', ts: 13, bastyon: 'bob', ...binding }],
      },
      ...change,
    }) as Message
  return { consent, msg, send }
}
describe('one-shot encrypted route reply', () => {
  it('does not reply to history, groups, forged metadata, another room or automatic replies', async () => {
    const { consent, send, msg } = setup()
    await consent.reply(msg())
    expect(consent.enable('room', 'lxmf')).toBe(true)
    for (const change of [
      { timestamp: 1 },
      { senderId: '@carol' },
      { chatId: 'other' },
      { encrypted: false },
      { editedAt: 10 },
      { rawContent: { ...msg().rawContent, bastyonMeshAuto: true } },
    ])
      await consent.reply(msg(change))
    for (const b of [
      { ts: 12 },
      { sig: 'other' },
      { bastyon: 'carol' },
      { net: 'meshcore' as const },
    ])
      await consent.reply(msg({}, b))
    expect(send).not.toHaveBeenCalled()
    await Promise.all([consent.reply(msg()), consent.reply(msg())])
    await consent.reply(msg())
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith('room', ['lxmf'], expect.any(Function))
    expect(consent.list.value).toEqual([])
  })
  it.each([
    'blocked',
    'forgotten',
    'withdrawn',
    'group',
    'offline',
    'social',
    'ignored',
    'owner',
    'key',
    'local',
    'membership',
  ])('stops on %s during encryption and stays off after recovery', async (field) => {
    const { consent, send, msg } = setup()
    const original = h.state[field] ?? false
    expect(consent.enable('room', 'lxmf')).toBe(true)
    send.mockImplementationOnce(async (_id, _nets, check) => {
      h.state[field] = typeof original === 'string' ? 'changed' : true
      expect(check()).toBeFalsy()
      expect(consent.list.value).toEqual([])
      h.state[field] = original
      expect(check()).toBeFalsy()
      return 'failed'
    })
    await consent.reply(msg())
    expect(send).toHaveBeenCalledOnce()
  })
  it('does not grant permission in an invitation or group', () => {
    const { consent } = setup()
    h.state.membership = 'invite'
    expect(consent.enable('room', 'lxmf')).toBe(false)
    h.state.membership = 'join'
    h.state.group = true
    expect(consent.enable('room', 'lxmf')).toBe(false)
  })
})
