// Стор Reticulum поверх настоящей Dexie (fake-indexeddb) и подменённых команд
// узла: identity из ключа аккаунта, интерфейсы в режиме Tor, announce →
// собеседники, сообщения LXMF → диалоги, судьба своих сообщений, настройки на
// аккаунт.
import { h, SELF, BOB, trackIncoming } from './reticulum-fixture'
import { db } from '@/db/database'
import { describe, it, expect, vi } from 'vitest'
import { deriveRnsIdentity } from '../reticulum/identity'
import { useMeshChatStore } from './mesh-chat-store'
import { allowedInterfaces, useReticulumStore } from './reticulum-store'
import { BINDING_KIND, useMeshRoutesStore } from './mesh-routes-store'
import { signBinding } from '../binding'
import * as ecc from 'tiny-secp256k1'
import { ECPairFactory } from 'ecpair'
import { Buffer } from 'buffer'
import { generatePocketnetAddress } from '@/blockchain/core/addresses/address-generator'
describe('reticulum node', () => {
  it('starts with the identity derived from the account key and the account settings', async () => {
    const rns = useReticulumStore()
    rns.ensureConfig()
    await rns.updateConfig({ displayName: 'Алиса', interfaces: [{ kind: 'auto' }] })
    expect(await rns.start()).toBeNull()
    expect(rns.status).toBe('running')
    expect(rns.address).toBe(SELF)
    const options = h.rns.start.mock.calls[0]![0] as {
      identity: Uint8Array
      displayName: string
      interfaces: unknown[]
    }
    expect(Array.from(options.identity)).toEqual(
      Array.from(await deriveRnsIdentity(new Uint8Array(32).fill(1)))
    )
    expect(options.displayName).toBe('Алиса')
    expect(options.interfaces).toEqual([{ kind: 'auto' }])
  })

  it('keeps only the radio in Tor mode', () => {
    const list = [
      { kind: 'tcp' as const, host: 'hub.example', port: 4242 },
      { kind: 'auto' as const },
      {
        kind: 'rnode' as const,
        port: '/dev/cu.usbserial-1',
        frequency: 869_525_000,
        bandwidth: 125_000,
        spreadingFactor: 8,
        codingRate: 5,
        txPower: 14,
      },
    ]
    expect(allowedInterfaces(list, true).map((i) => i.kind)).toEqual(['rnode'])
    expect(allowedInterfaces(list, false)).toHaveLength(3)
    const radio = list.find((i) => i.kind === 'rnode')!
    const fakeRadio = { ...radio, port: 'tcp:host.test:4242' }
    expect(allowedInterfaces([fakeRadio], true)).toEqual([])
    expect(allowedInterfaces([fakeRadio], false)).toEqual([])
  })

  it('does not restart a working path when the local bind fails', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    const rns = useReticulumStore()
    try {
      h.rns.status.mockResolvedValue({
        running: true,
        interfaces: [
          { kind: 'server', name: 'test', started: false, online: false },
          { kind: 'tcp', name: 'other', started: true, online: true },
        ],
        paths: 1,
        propagationNode: null,
      } as never)
      await rns.start()
      await vi.advanceTimersByTimeAsync(180000)
      expect(h.rns.stop).not.toHaveBeenCalled()
    } finally {
      await rns.stop()
      h.rns.status.mockResolvedValue({
        running: true,
        interfaces: [],
        paths: 0,
        propagationNode: null,
      })
      vi.useRealTimers()
    }
  })

  it('refuses to start without the account key', async () => {
    h.auth.keyPair.privateKey = null
    expect(await useReticulumStore().start()).toBe('no_account_key')
    expect(h.rns.start).not.toHaveBeenCalled()
  })

  it('starts on sign-in only when autostart is on', async () => {
    const rns = useReticulumStore()
    await rns.autostart()
    expect(h.rns.start).not.toHaveBeenCalled()
    await rns.updateConfig({ autostart: true })
    await rns.autostart()
    await rns.autostart()
    expect(h.rns.start).toHaveBeenCalledTimes(1)
    expect(rns.status).toBe('running')
  })

  it('desktop: autostart downloads the missing mesh module, then starts', async () => {
    Object.assign(h.meshModule, { required: true, installed: false })
    const rns = useReticulumStore()
    await rns.autostart()
    expect(h.meshModule.install).not.toHaveBeenCalled()

    await rns.updateConfig({ autostart: true })
    await rns.autostart()
    expect(h.meshModule.install).toHaveBeenCalledTimes(1)
    expect(h.rns.start).toHaveBeenCalledTimes(1)
  })

  it('desktop: no module for this build — no download, no start', async () => {
    Object.assign(h.meshModule, { required: true, installed: false, supported: false })
    const rns = useReticulumStore()
    await rns.updateConfig({ autostart: true })
    await rns.autostart()
    expect(h.meshModule.install).not.toHaveBeenCalled()
    expect(h.rns.start).not.toHaveBeenCalled()
    expect(rns.status).toBe('idle')
  })

  it('restarts the node later when an interface did not come up', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    try {
      h.rns.status.mockResolvedValue({
        running: true,
        interfaces: [
          { name: 'hub:4242', kind: 'tcp', started: false, online: false, rxBytes: 0, txBytes: 0 },
        ],
        paths: 0,
        propagationNode: null,
      } as never)
      const rns = useReticulumStore()
      await rns.start()
      expect(h.rns.start).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(59_000)
      expect(h.rns.stop).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(2_000)
      await vi.waitFor(() => expect(h.rns.start).toHaveBeenCalledTimes(2))
      expect(h.rns.stop).toHaveBeenCalledTimes(1)
      // Всё поднялось — перезапусков больше нет.
      h.rns.status.mockResolvedValue({
        running: true,
        interfaces: [],
        paths: 0,
        propagationNode: null,
      } as never)
      await rns.refreshStatus()
      await vi.advanceTimersByTimeAsync(600_000)
      expect(h.rns.start).toHaveBeenCalledTimes(2)
      await rns.stop()
    } finally {
      vi.useRealTimers()
    }
  })

  it('interface came up before the planned restart — no restart', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    try {
      h.rns.status.mockResolvedValue({
        running: true,
        interfaces: [
          { name: 'hub:4242', kind: 'tcp', started: false, online: false, rxBytes: 0, txBytes: 0 },
        ],
        paths: 0,
        propagationNode: null,
      } as never)
      const rns = useReticulumStore()
      await rns.start()
      h.rns.status.mockResolvedValue({
        running: true,
        interfaces: [],
        paths: 0,
        propagationNode: null,
      } as never)
      await rns.refreshStatus()
      await vi.advanceTimersByTimeAsync(600_000)
      expect(h.rns.stop).not.toHaveBeenCalled()
      expect(h.rns.start).toHaveBeenCalledTimes(1)
      await rns.stop()
    } finally {
      vi.useRealTimers()
    }
  })

  it('follows the progress of a NomadNet transfer', async () => {
    const rns = useReticulumStore()
    await rns.start()
    h.rns.onEvent!({ kind: 'progress', received: 3, total: 8 })
    expect(rns.transfer).toEqual({ received: 3, total: 8 })
    await rns.reset()
    expect(rns.transfer).toBeNull()
  })

  it('learns a mesh route from the binding attached to an LXMF message', async () => {
    const rns = useReticulumStore()
    await rns.start()
    const privateKey = Uint8Array.from({ length: 32 }, (_, i) => i + 40)
    const publicKey = new Uint8Array(ECPairFactory(ecc).fromPrivateKey(privateKey).publicKey)
    const address = generatePocketnetAddress(Buffer.from(publicKey)).address
    const binding = signBinding({
      address,
      privateKey,
      publicKey,
      identity: await deriveRnsIdentity(privateKey),
    })
    const message = (from: string) => ({
      kind: 'message',
      id: `m-${from}`,
      from,
      title: '',
      content: 'привет',
      timestamp: 1_790_000_000,
      signed: true,
      method: 'direct',
      attachments: [],
      custom: { kind: BINDING_KIND, data: JSON.stringify(binding) },
    })
    const saved = trackIncoming()
    for (const signature of ['invalid', undefined, 'unknown']) {
      h.rns.onEvent!({ ...message(binding.dest), signed: false, signature })
      expect(useMeshRoutesStore().routeFor(address)).toBeNull()
    }
    // Чужая запись в сообщении с другого адреса — не маршрут.
    h.rns.onEvent!(message('cc'.repeat(16)))
    expect(useMeshRoutesStore().routeFor(address)).toBeNull()
    h.rns.onEvent!(message(binding.dest))
    expect(useMeshRoutesStore().routeFor(address)).toMatchObject({ via: 'lxmf' })
    await saved()
    const chat = useMeshChatStore()
    expect(chat.dialogs).toHaveLength(3)
    const separate = chat.dialogs.find((d) => d.unverified)!
    expect(chat.canSend(separate.id)).toBe(false)
    expect((await chat.exportMessages(separate.id)).map((m) => m.text)).toEqual(['привет'])
    chat.reset()
    await chat.ensureLoaded()
    expect(chat.dialogs.find((d) => d.unverified)?.unread).toBe(1)
    expect(await db.meshMessages.count()).toBe(3)
  })

  it('isolates unsigned legacy history once and keeps outgoing messages and media', async () => {
    const chat = useMeshChatStore()
    const id = await chat.ensureLxmfDialog(SELF, BOB, 'Bob')
    await db.meshDialogs.update(id, {
      lxmfChecked: undefined,
      lastText: 'legacy',
      lastTs: 10,
      unread: 1,
    })
    const record = {
      account: h.auth.address!,
      dialogId: id,
      senderTs: 1,
      senderName: null,
      senderId: BOB,
    }
    await db.meshMessages.bulkAdd([
      { ...record, id: 'out', dedupKey: 'out', text: 'mine', status: 'sent', mine: true, ts: 5 },
      {
        ...record,
        id: 'in',
        dedupKey: id + '|in',
        text: 'legacy',
        status: 'received',
        mine: false,
        ts: 10,
        attachments: [
          { kind: 'file', name: 'data', mime: 'text/plain', data: new Uint8Array([1]) },
        ],
      },
    ])
    for (let run = 0; run < 2; run++) {
      chat.reset()
      await chat.ensureLoaded()
      const separate = chat.dialogs.find((d) => d.unverified)!
      expect(separate).toMatchObject({ lastText: 'legacy', unread: 1 })
      expect(chat.dialogs.find((d) => d.id === id)).toMatchObject({ lastText: 'mine', unread: 0 })
      expect((await chat.exportMessages(id)).map((m) => m.text)).toEqual(['mine'])
      expect(await db.meshMessages.get('in')).toMatchObject({
        dialogId: separate.id,
        lxmfSignature: 'unknown',
        attachments: [{ name: 'data' }],
      })
    }
  })

  it('keeps the settings per account', async () => {
    const rns = useReticulumStore()
    rns.ensureConfig()
    await rns.updateConfig({ displayName: 'Алиса' })
    h.auth.address = 'PBobAddressXXXXXXXXXXXXXXXXXXXXXX'
    rns.ensureConfig()
    expect(rns.config.displayName).toBe('')
    h.auth.address = 'PAliceAddressXXXXXXXXXXXXXXXXXXXX'
    rns.ensureConfig()
    expect(rns.config.displayName).toBe('Алиса')
  })
})

describe('reticulum chats', () => {
  it('lists announced peers and keeps their messages in LXMF chats', async () => {
    const rns = useReticulumStore()
    await rns.start()
    const finishIncoming = trackIncoming()
    const emit = h.rns.onEvent!
    emit({
      kind: 'announce',
      aspect: 'lxmf.delivery',
      dest: BOB,
      identity: 'cc'.repeat(16),
      name: 'Боб',
      hops: 2,
    })
    emit({
      kind: 'announce',
      aspect: 'lxmf.propagation',
      dest: 'dd'.repeat(16),
      identity: 'ee'.repeat(16),
      name: null,
      hops: 1,
    })
    expect(rns.contacts.map((p) => p.name)).toEqual(['Боб'])
    expect(rns.propagationNodes).toHaveLength(1)
    // Адрес из прошлых запусков: когда его слышали, а не сейчас; свежие — выше.
    emit({
      kind: 'announce',
      aspect: 'lxmf.delivery',
      dest: 'c0'.repeat(16),
      identity: 'c1'.repeat(16),
      name: 'Старый',
      hops: 3,
      heard: 1_700_000_000,
    })
    expect(rns.contacts.map((p) => p.name)).toEqual(['Боб', 'Старый'])
    expect(rns.contacts[1]!.seen).toBe(1_700_000_000_000)
    // Announce без имени (ответ на запрос пути) не стирает известное имя.
    emit({
      kind: 'announce',
      aspect: 'lxmf.delivery',
      dest: BOB,
      identity: 'cc'.repeat(16),
      name: null,
      hops: 1,
    })
    expect(rns.contacts.find((p) => p.dest === BOB)).toMatchObject({ name: 'Боб', hops: 1 })

    emit({
      kind: 'message',
      id: 'm1',
      from: BOB,
      title: '',
      content: 'привет из Reticulum',
      timestamp: 1_790_000_000,
      signed: true,
      method: 'direct',
    })
    emit({
      kind: 'message',
      id: 'm1',
      from: BOB,
      title: '',
      content: 'привет из Reticulum',
      timestamp: 1_790_000_000,
      signed: true,
      method: 'propagated',
    })
    const chat = useMeshChatStore()
    await finishIncoming()
    expect(chat.dialogs).toHaveLength(1)
    const dialog = chat.dialogs[0]!
    expect(dialog).toMatchObject({
      id: `mesh:lx:${SELF}:u:${BOB}`,
      network: 'lxmf',
      name: 'Боб',
      lastText: 'привет из Reticulum',
      unread: 1,
    })
    // Тот же id пришёл вторым путём (узел доставки) — одно сообщение.
    await vi.waitFor(async () => expect(await db.meshMessages.count()).toBe(1))
  })
})

it.each(['direct', 'propagated'])(
  'filters %s before learning, notification or sending, even after restart',
  async (method) => {
    const { notifyMessage } = await import('@/composables/use-browser-notifications')
    const rns = useReticulumStore()
    const chat = useMeshChatStore()
    const routes = useMeshRoutesStore()
    const privateKey = new Uint8Array(32).fill(63)
    const publicKey = new Uint8Array(ECPairFactory(ecc).fromPrivateKey(privateKey).publicKey)
    const address = generatePocketnetAddress(Buffer.from(publicKey)).address
    const binding = signBinding({
      address,
      publicKey,
      privateKey,
      identity: await deriveRnsIdentity(privateKey),
    })
    const receipt = method === 'propagated' ? 'ab'.repeat(32) : undefined
    const packet = {
      kind: 'message',
      id: 'abcd',
      from: binding.dest,
      title: '',
      content: 'filtered',
      timestamp: 100,
      signed: true,
      method,
      receipt,
      custom: { kind: BINDING_KIND, data: JSON.stringify(binding) },
    }
    routes.setLxmfRule(binding.dest, 'block')
    routes.reset()
    await rns.start()
    const saved = trackIncoming()
    h.rns.onEvent!(packet)
    routes.setLxmfRule(binding.dest, null)
    routes.setKnownOnly(true)
    h.rns.onEvent!(packet)
    await saved()
    expect(routes.routeFor(address)).toBeNull()
    expect(chat.dialogs).toEqual([])
    expect(await db.meshMessages.count()).toBe(0)
    expect(h.rns.send).not.toHaveBeenCalled()
    expect(notifyMessage).not.toHaveBeenCalled()
    expect(h.rns.stored).toHaveBeenCalledTimes(receipt ? 2 : 0)
    routes.setLxmfRule(binding.dest, 'allow')
    const accepted = trackIncoming()
    h.rns.onEvent!({ ...packet, signature: 'unknown', signed: false, id: 'unverified' })
    h.rns.onEvent!(packet)
    await accepted()
    expect(await db.meshMessages.count()).toBe(1)
    expect(routes.routeFor(address)?.binding.dest).toBe(binding.dest)
    const id = chat.dialogs[0]!.id
    expect(chat.canSend(id)).toBe(true)
    routes.setLxmfRule(binding.dest, 'block')
    expect(chat.canSend(id)).toBe(false)
    expect((await chat.send(id, 'disabled')).ok).toBe(false)
    expect(h.rns.send).not.toHaveBeenCalled()
    await rns.stop()
  }
)
