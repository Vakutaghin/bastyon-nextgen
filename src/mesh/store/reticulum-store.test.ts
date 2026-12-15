// Стор Reticulum поверх настоящей Dexie (fake-indexeddb) и подменённых команд
// узла: identity из ключа аккаунта, интерфейсы в режиме Tor, announce →
// собеседники, сообщения LXMF → диалоги, судьба своих сообщений, настройки на
// аккаунт.

import 'fake-indexeddb/auto'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const auth = {
    address: 'PAliceAddressXXXXXXXXXXXXXXXXXXXX' as string | null,
    keyPair: { privateKey: new Uint8Array(32).fill(1) as Uint8Array | null },
  }
  const tor = { enabled: false }
  const rns = {
    onEvent: null as null | ((ev: unknown) => void),
    start: vi.fn(async (_o: unknown, cb: (ev: unknown) => void) => {
      rns.onEvent = cb
      return { address: 'aa'.repeat(16), identityHash: 'bb'.repeat(16) }
    }),
    stop: vi.fn(async () => {}),
    status: vi.fn(async () => ({ running: true, interfaces: [], paths: 0, propagationNode: null })),
    send: vi.fn(async (..._args: unknown[]) => ({ id: 'msg-1' })),
    setPropagationNode: vi.fn(async (_h: string | null) => {}),
    paper: vi.fn(async (_to: string, _text: string) => ({ uri: 'lxm://cGFwZXI' })),
  }
  // Модуль mesh-сетей приложения для компьютера; required: false — Android.
  const meshModule = {
    required: false,
    supported: true,
    installed: true,
    refresh: vi.fn(async () => {}),
    install: vi.fn(async () => {
      meshModule.installed = meshModule.supported
      return meshModule.installed
    }),
  }
  return { auth, tor, rns, meshModule }
})

vi.mock('@/blockchain', () => ({ useAuthStore: () => h.auth }))
vi.mock('@/stores/tor-store', () => ({ useTorStore: () => h.tor }))
vi.mock('@/stores/mesh-module-store', () => ({ useMeshModuleStore: () => h.meshModule }))
vi.mock('@/composables/use-browser-notifications', () => ({ notifyMessage: vi.fn() }))
vi.mock('@/assets/sounds/glass.mp3', () => ({ default: 'glass.mp3' }))
vi.mock('../reticulum/rns-api', () => ({
  isRnsAvailable: () => true,
  rnsStart: h.rns.start,
  rnsStop: h.rns.stop,
  rnsStatus: h.rns.status,
  rnsSend: h.rns.send,
  rnsAnnounce: vi.fn(async () => {}),
  rnsSetPropagationNode: h.rns.setPropagationNode,
  rnsSync: vi.fn(async () => {}),
  rnsPaper: h.rns.paper,
  rnsLearn: vi.fn(async () => {}),
}))

import { db, resetDbAvailabilityForTests } from '@/db/database'
import { deriveRnsIdentity } from '../reticulum/identity'
import { LXMF_MAX_ATTACHMENT_BYTES, useMeshChatStore } from './mesh-chat-store'
import { allowedInterfaces, useReticulumStore } from './reticulum-store'
import { BINDING_KIND, useMeshRoutesStore } from './mesh-routes-store'
import { signBinding } from '../binding'
import * as ecc from 'tiny-secp256k1'
import { ECPairFactory } from 'ecpair'
import { Buffer } from 'buffer'
import { generatePocketnetAddress } from '@/blockchain/core/addresses/address-generator'

const SELF = 'aa'.repeat(16)
const BOB = 'b0'.repeat(16)

beforeEach(async () => {
  resetDbAvailabilityForTests()
  await Promise.all(db.tables.map((t) => t.clear()))
  localStorage.clear()
  setActivePinia(createPinia())
  h.auth.address = 'PAliceAddressXXXXXXXXXXXXXXXXXXXX'
  h.auth.keyPair.privateKey = new Uint8Array(32).fill(1)
  h.tor.enabled = false
  Object.assign(h.meshModule, { required: false, supported: true, installed: true })
  vi.clearAllMocks()
})

// onEvent не ждет receiveLxmf. Диалог появляется до записи сообщения,
// а незавершенная запись может попасть в базу уже после очистки в beforeEach.
function trackIncoming() {
  const received = vi.spyOn(useMeshChatStore(), 'receiveLxmf')
  return async () => {
    await Promise.all(received.mock.results.map((result) => result.value))
    received.mockRestore()
  }
}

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
    // Чужая запись в сообщении с другого адреса — не маршрут.
    h.rns.onEvent!(message('cc'.repeat(16)))
    expect(useMeshRoutesStore().routeFor(address)).toBeNull()
    h.rns.onEvent!(message(binding.dest))
    expect(useMeshRoutesStore().routeFor(address)).toMatchObject({ via: 'lxmf' })
    // Оба сообщения легли в чаты — до следующего теста.
    await saved()
    expect(useMeshChatStore().dialogs).toHaveLength(2)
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

  it('keeps LXMF attachments and shows them as pictures and files', async () => {
    const rns = useReticulumStore()
    await rns.start()
    const finishIncoming = trackIncoming()
    h.rns.onEvent!({
      kind: 'message',
      id: 'm-att',
      from: BOB,
      title: '',
      content: 'смотри',
      timestamp: 1_790_000_000,
      signed: true,
      method: 'direct',
      attachments: [
        { kind: 'image', name: 'image.webp', mime: 'image/webp', data: 'UklGRg==' },
        { kind: 'file', name: 'plan.txt', mime: 'application/octet-stream', data: 'cGxhbg==' },
      ],
    })
    const chat = useMeshChatStore()
    await finishIncoming()
    expect(chat.dialogs).toHaveLength(1)
    const id = chat.dialogs[0]!.id
    expect(chat.dialogs[0]!.lastText).toBe('смотри')
    await chat.openDialog(id)
    const shown = chat.messengerMessages(id)
    expect(shown.map((m) => [m.type, m.text])).toEqual([
      ['image', 'image.webp'],
      ['file', 'plan.txt'],
      ['text', 'смотри'],
    ])
    expect(shown[0]!.url).toMatch(/^blob:/)
    expect(shown[1]!.info).toMatchObject({ name: 'plan.txt', size: 4 })
    // Байты лежат в базе — после перезапуска картинка на месте.
    const saved = await db.meshMessages.toArray()
    expect(Array.from(saved[0]!.attachments![1]!.data)).toEqual(
      [...'plan'].map((c) => c.charCodeAt(0))
    )
  })

  it('sends attachments through the node, within the size limit', async () => {
    const rns = useReticulumStore()
    await rns.start()
    const chat = useMeshChatStore()
    const id = await chat.ensureLxmfDialog(SELF, BOB, 'Боб')
    const photo = {
      kind: 'image' as const,
      name: 'photo.jpg',
      mime: 'image/jpeg',
      data: new Uint8Array([1, 2, 3]),
    }
    expect(await chat.sendAttachments(id, [photo], 'подпись')).toEqual({ ok: true })
    await vi.waitFor(() =>
      expect(h.rns.send).toHaveBeenCalledWith(
        BOB,
        'подпись',
        'auto',
        '',
        [{ kind: 'image', name: 'photo.jpg', mime: 'image/jpeg', data: 'AQID' }],
        undefined
      )
    )
    expect(chat.dialogs.find((d) => d.id === id)!.lastText).toBe('подпись')
    const huge = { ...photo, data: new Uint8Array(LXMF_MAX_ATTACHMENT_BYTES + 1) }
    expect(await chat.sendAttachments(id, [huge])).toEqual({ ok: false, error: 'too_large' })

    // Не ушло — «Повторить» у картинки повторяет всё сообщение.
    const shown = chat.messengerMessages(id)
    h.rns.onEvent!({ kind: 'state', id: 'msg-1', state: 'failed' })
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('failed'))
    expect(await chat.retry(id, shown[0]!.id)).toBe(true)
    await vi.waitFor(() => expect(h.rns.send).toHaveBeenCalledTimes(2))
  })

  it('makes a paper message and keeps it in the chat', async () => {
    const rns = useReticulumStore()
    await rns.start()
    const chat = useMeshChatStore()
    const id = await chat.ensureLxmfDialog(SELF, BOB, 'Боб')
    expect(await chat.sendPaper(id, '  на бумаге  ')).toEqual({ ok: true, uri: 'lxm://cGFwZXI' })
    expect(h.rns.paper).toHaveBeenCalledWith(BOB, 'на бумаге')
    expect(chat.messengerMessages(id).map((m) => [m.text, m.status])).toEqual([
      ['на бумаге', 'sent'],
    ])
    expect(await chat.sendPaper(id, ' ')).toEqual({ ok: false, error: 'empty' })
  })

  it('sends through the node and follows the delivery state', async () => {
    const rns = useReticulumStore()
    await rns.start()
    const chat = useMeshChatStore()
    const id = await chat.ensureLxmfDialog(SELF, BOB, 'Боб')
    expect(chat.canSend(id)).toBe(true)
    expect(chat.textLimit(id)).toBe(8000)
    expect(await chat.send(id, 'как дела?')).toEqual({ ok: true })
    await vi.waitFor(() =>
      expect(h.rns.send).toHaveBeenCalledWith(BOB, 'как дела?', 'auto', '', [], undefined)
    )
    h.rns.onEvent!({ kind: 'state', id: 'msg-1', state: 'sent' })
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('sent'))
    h.rns.onEvent!({ kind: 'state', id: 'msg-1', state: 'delivered' })
    await vi.waitFor(() => expect(chat.messengerMessages(id)[0]!.status).toBe('delivered'))

    await rns.stop()
    expect(chat.canSend(id)).toBe(false)
  })
})
