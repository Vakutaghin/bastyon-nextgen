// Mesh-диалоги (переписка через радио, src/mesh) в общем списке мессенджера:
// вперемешку с комнатами Matrix по свежести, непрочитанные в общем счётчике,
// видны без Matrix, а открытие, отправка, повтор и удаление идут в mesh-стор,
// не трогая Matrix. Выход отключает радио и стирает переписку.

import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { Message } from '../types'
import { h, MESH_ID, dialog } from './messenger-mesh-fixture'
import { useMessengerStore } from './messenger-store'
import { useMessengerUiStore } from './messenger-ui-store'

describe('mesh chats in the messenger', () => {
  it('lists mesh and Matrix chats together, freshest first, and counts chats with unread', () => {
    const store = useMessengerStore()
    useMessengerUiStore().setDialogs([
      dialog('!old:host', 1000, 1),
      dialog('!new:host', 5000, 3),
      dialog('!read:host', 4000, 0),
    ])
    expect(store.dialogs.map((d) => d.id)).toEqual([
      '!new:host',
      '!read:host',
      MESH_ID,
      '!old:host',
    ])
    // Два чата Matrix с 1 и 3 сообщениями и mesh-чат с 2 — три чата, не шесть сообщений.
    expect(store.totalUnreadCount).toBe(3)
  })

  it('shows mesh chats while Matrix has not loaded anything', () => {
    const store = useMessengerStore()
    expect(store.isDialogsLoading).toBe(false)
    h.mesh.dialogs = []
    expect(store.isDialogsLoading).toBe(true)
  })

  it('opens a mesh chat without touching Matrix', async () => {
    const store = useMessengerStore()
    await store.openChat(MESH_ID)
    expect(store.activeChatId).toBe(MESH_ID)
    expect(h.mesh.openDialog).toHaveBeenCalledWith(MESH_ID)
    expect(h.chat.loadMessages).not.toHaveBeenCalled()
    expect(h.matrix.getRoom).not.toHaveBeenCalled()
    expect(store.activeMessages.map((m) => m.text)).toEqual(['по радио'])
    expect(store.activeDialog?.id).toBe(MESH_ID)
  })

  it('sends, retries and deletes through the mesh store', async () => {
    const store = useMessengerStore()
    await store.sendMessage(MESH_ID, 'привет')
    await store.retryMessage(MESH_ID, `${MESH_ID}|1`)
    expect(h.mesh.send).toHaveBeenCalledWith(MESH_ID, 'привет')
    expect(h.mesh.retry).toHaveBeenCalledWith(
      MESH_ID,
      `${MESH_ID}|1`,
      expect.any(Function),
      expect.any(Function)
    )
    expect(h.chat.sendMessage).not.toHaveBeenCalled()

    await store.openChat(MESH_ID)
    store.deleteDialog(MESH_ID)
    expect(store.activeChatId).toBeNull()
    expect(h.mesh.deleteDialog).toHaveBeenCalledWith(MESH_ID)
    expect(h.matrix.leaveAndForgetRoom).not.toHaveBeenCalled()

    await store.sendMessage('!room:host', 'matrix')
    expect(h.chat.sendMessage).toHaveBeenCalledWith('!room:host', 'matrix')
  })

  it('loads mesh chats on sign-in even when Matrix fails', async () => {
    const store = useMessengerStore()
    await store.initMatrix()
    expect(h.mesh.ensureLoaded).toHaveBeenCalled()
    await store.initMatrix()
    for (const network of [h.connection, h.meshtastic, h.reticulum]) {
      expect(network.autostart).toHaveBeenCalledTimes(1)
    }
    store.logout()
  })

  it('disconnects the radios, stops Reticulum and wipes mesh chats on sign-out', async () => {
    const store = useMessengerStore()
    store.logout({ purge: true })
    expect(h.connection.reset).toHaveBeenCalled()
    expect(h.meshtastic.reset).toHaveBeenCalled()
    expect(h.reticulum.reset).toHaveBeenCalled()
    expect(h.mesh.reset).toHaveBeenCalledWith({ purge: true })
    await store.purgeAccountData('PBob')
    expect(h.mesh.purgeAccount).toHaveBeenCalledWith('PBob')
    expect(h.matrix.purgeLocalData).toHaveBeenCalledWith({ address: 'PBob' })
  })
})

describe('one dialog, several routes', () => {
  // Боб — собеседник Bastyon (Matrix-id — hex адреса), поделился адресом LXMF.
  const BOB = 'PBobBobBobBobBobBobBobBobBobBobBob'
  const BOB_MX = `@${[...BOB].map((c) => c.charCodeAt(0).toString(16)).join('')}:matrix.pocketnet.app`
  const ROOM = '!bob:host'
  const SELF = 'a1'.repeat(16)
  const BOB_LXMF = 'b2'.repeat(16)
  const ROUTED = `mesh:lx:${SELF}:u:${BOB_LXMF}`

  function setup() {
    h.routes.list = [{ contact: BOB, binding: { net: 'lxmf', dest: BOB_LXMF } }]
    h.reticulum.address = SELF
    h.reticulum.status = 'running'
    const matrixMsg = (id: string, ts: number, mine = false): Message => ({
      id,
      chatId: ROOM,
      senderId: mine ? 'me' : BOB_MX,
      text: id,
      type: 'text',
      timestamp: ts,
      read: true,
      status: 'sent',
    })
    h.chat.messages[ROOM] = [matrixMsg('до', 1000), matrixMsg('после', 5000, true)]
    const lxmf: Message = {
      id: `${ROUTED}|1`,
      chatId: ROUTED,
      senderId: `mesh:lx:u:${BOB_LXMF}`,
      senderName: 'Bob LXMF',
      text: 'по Reticulum',
      type: 'text',
      timestamp: 3000,
      read: true,
      status: 'sent',
      transport: 'lxmf',
    }
    h.mesh.messengerMessages = vi.fn((id: string) => (id === ROUTED ? [lxmf] : []))
    h.mesh.messengerDialogs = [
      dialog(ROUTED, 6000, 2, 'meshcore'),
      dialog(MESH_ID, 3000, 1, 'meshcore'),
    ]
    h.mesh.dialogs = [{ id: ROUTED }, { id: MESH_ID }]
    const ui = useMessengerUiStore()
    const bob = dialog(ROOM, 5000, 1)
    bob.partner = { id: BOB_MX, name: 'Боб' }
    ui.setDialogs([bob])
    return { store: useMessengerStore(), ui, lxmf }
  }

  it('pins files, photos, voice and answers to the selected LXMF address', async () => {
    const { store, ui } = setup()
    ui.syncState = 'ERROR'
    const target = {
      id: 'local',
      chatId: ROUTED,
      transport: 'lxmf',
      meshReplyable: true,
    } as Message
    for (const kind of ['file', 'audio', 'image'] as const) {
      const files = [
        {
          kind,
          name: 'file',
          mime: kind === 'audio' ? 'audio/ogg' : 'image/png',
          data: new Uint8Array([1]),
        },
      ]
      expect(await store.sendMeshDraft(ROOM, ROUTED, 'hello', files, target)).toBe(true)
      expect(h.mesh.sendAttachments).toHaveBeenLastCalledWith(ROUTED, files, 'hello', 'local')
    }
    expect(await store.sendMeshDraft(ROOM, ROUTED, 'reply', [], target)).toBe(true)
    expect(await store.sendMeshDraft(ROOM, ROUTED, 'bad', [], { ...target, chatId: 'other' })).toBe(
      false
    )
    expect(await store.replyToMessage(ROOM, 'reply', '$server')).toBe(false)
    h.chat.messages[ROOM] = [{ id: 'media', type: 'file', status: 'failed', text: 'rejected' }]
    await store.retryMessage(ROOM, 'media')
    expect(h.chat.retryMessage).not.toHaveBeenCalled()
    ui.syncState = 'SYNCING'
    expect(await store.sendMeshDraft(ROOM, ROUTED, 'late', [], target)).toBe(false)
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
    expect(h.mesh.send).toHaveBeenCalledTimes(1)
  })

  it('keeps the Reticulum chat inside the Bastyon dialog', async () => {
    const { store } = setup()
    // Отдельного LXMF-диалога в списке нет; свежее и непрочитанное — у Боба.
    expect(store.dialogs.map((d) => d.id)).toEqual([ROOM, MESH_ID])
    const bob = store.dialogs[0]!
    expect(bob.unreadCount).toBe(1 + 2)
    // Непрочитанное и в Matrix, и в радио — одна строка и одна в счётчике.
    expect(store.totalUnreadCount).toBe(2)
    expect(bob.lastMessage).toMatchObject({ timestamp: 6000, chatId: ROOM })

    await store.openChat(ROOM)
    expect(h.mesh.ensureLxmfDialog).toHaveBeenCalledWith(SELF, BOB_LXMF, 'Боб')
    await vi.waitFor(() => expect(h.mesh.openDialog).toHaveBeenCalledWith(ROUTED, { routed: true }))
    // Лента — по времени, входящее LXMF — от Боба.
    expect(store.activeMessages.map((m) => m.text)).toEqual(['до', 'по Reticulum', 'после'])
    expect(store.activeMessages[1]).toMatchObject({ senderId: BOB_MX, senderName: 'Боб' })
  })

  it('sends over Reticulum while the chat server is unreachable, or when chosen', async () => {
    const { store, ui } = setup()
    ui.syncState = 'ERROR'
    await store.sendMessage(ROOM, 'без интернета')
    expect(h.mesh.send).toHaveBeenCalledWith(ROUTED, 'без интернета')
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
    // Без сервера история Matrix не придёт — лента LXMF сразу.
    ui.activeChatId = ROOM
    ui.isMessagesLoading = true
    expect(store.isMessagesLoading).toBe(false)
    expect(store.activeMeshRoute).toMatchObject({ meshId: ROUTED, online: false, viaMesh: true })

    ui.syncState = 'SYNCING'
    expect(store.isMessagesLoading).toBe(true)
    await store.sendMessage(ROOM, 'по серверу')
    expect(h.chat.sendMessage).toHaveBeenCalledWith(ROOM, 'по серверу')

    store.toggleMeshRoute(ROOM)
    await store.sendMessage(ROOM, 'выбран Reticulum')
    expect(h.mesh.send).toHaveBeenLastCalledWith(ROUTED, 'выбран Reticulum')
    expect(store.activeMeshRoute).toMatchObject({ forced: true, online: true, viaMesh: true })
  })

  it('keeps both sides of mesh history local across Matrix reconnects', async () => {
    const { store, ui, lxmf: incoming } = setup()
    h.mesh.messengerMessages = vi.fn(() => [
      incoming,
      { ...incoming, senderId: 'me', id: ROUTED + '|2', timestamp: 4000, text: 'local reply' },
    ])
    ui.syncState = 'ERROR'
    await store.openChat(ROOM)
    await vi.waitFor(() => expect(h.mesh.openDialog).toHaveBeenCalled())
    for (const state of ['SYNCING', 'ERROR', 'SYNCING'] as const) {
      ui.syncState = state
      await nextTick()
      expect(store.activeMessages.map((m) => m.text)).toEqual([
        'до',
        'по Reticulum',
        'local reply',
        'после',
      ])
    }
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
    expect(h.chat.retryMessage).not.toHaveBeenCalled()
    expect(h.mesh.send).not.toHaveBeenCalled()
  })

  it('sends through Matrix to people without a route', async () => {
    const { store, ui } = setup()
    h.routes.list = []
    ui.syncState = 'ERROR'
    await store.sendMessage(ROOM, 'привет')
    expect(h.chat.sendMessage).toHaveBeenCalledWith(ROOM, 'привет')
    expect(h.mesh.send).not.toHaveBeenCalled()
    expect(store.dialogs.map((d) => d.id)).toEqual([ROUTED, ROOM, MESH_ID])
  })

  it('goes over a Meshtastic radio with the node key from the binding', async () => {
    const { store, ui } = setup()
    h.routes.list = [
      { contact: BOB, binding: { net: 'meshtastic', dest: '0a0b0c0d', key: 'ab'.repeat(32) } },
    ]
    h.reticulum.status = 'idle'
    h.reticulum.address = null
    h.meshtastic.status = 'connected'
    h.meshtastic.self = { nodeNum: 0x11223344 }
    ui.syncState = 'ERROR'
    await store.sendMessage(ROOM, 'по Meshtastic')
    expect(h.mesh.ensureMeshtasticDirectDialog).toHaveBeenCalledWith(0x11223344, {
      num: 0x0a0b0c0d,
      name: 'Боб',
      publicKey: 'ab'.repeat(32),
    })
    expect(h.mesh.send).toHaveBeenCalledWith(
      'mesh:mt:11223344:u:0a0b0c0d:owner:' + BOB,
      'по Meshtastic'
    )
  })

  it('does not silently fall through to Matrix during a radio key conflict', async () => {
    const { store, ui } = setup()
    h.routes.list = [
      { contact: BOB, binding: { net: 'meshtastic', dest: '01020304', key: 'ab'.repeat(32) } },
    ]
    h.meshtastic.self = { nodeNum: 1 }
    h.meshtastic.status = 'connected'
    ui.syncState = 'ERROR'
    const conflict = {
      id: 'mesh:mt:00000001:u:01020304:owner:' + BOB,
      pendingPublicKey: 'ac'.repeat(32),
    }
    h.mesh.dialogs.push(conflict)
    h.mesh.canSend.mockReturnValue(false)
    ui.activeChatId = ROOM
    expect(store.activeMeshRoute?.blockedByKey).toBe(true)
    await store.sendMessage(ROOM, 'draft')
    h.chat.messages[ROOM] = [{ id: 'draft', text: 'draft', status: 'failed', type: 'text' }]
    await store.retryMessage(ROOM, 'draft')
    expect(h.chat.retryMessage).not.toHaveBeenCalled()
    expect(h.mesh.send).not.toHaveBeenCalled()
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
  })

  it('goes over a MeshCore radio when Reticulum is not running', async () => {
    const { store, ui } = setup()
    const RADIO = 'c4'.repeat(32)
    const OWN_RADIO = 'd5'.repeat(32)
    h.routes.list = [
      { contact: BOB, binding: { net: 'lxmf', dest: BOB_LXMF } },
      { contact: BOB, binding: { net: 'meshcore', dest: RADIO, key: RADIO } },
    ]
    h.reticulum.status = 'idle'
    h.reticulum.address = null
    h.connection.status = 'connected'
    h.connection.self = { publicKey: OWN_RADIO }
    h.connection.session = { contacts: new Map([[RADIO, { publicKey: RADIO, name: 'Боб' }]]) }
    const MC = `mesh:mc:${OWN_RADIO.slice(0, 12)}:u:${RADIO.slice(0, 12)}:owner:${BOB}`
    ui.syncState = 'ERROR'
    await store.sendMessage(ROOM, 'по радио MeshCore')
    expect(h.mesh.ensureDirectDialog).toHaveBeenCalledWith(OWN_RADIO, {
      publicKey: RADIO,
      name: 'Боб',
    })
    expect(h.mesh.send).toHaveBeenCalledWith(MC, 'по радио MeshCore')
    ui.activeChatId = ROOM
    expect(store.activeMeshRoute).toMatchObject({ net: 'meshcore', nets: ['lxmf', 'meshcore'] })
  })

  it('does not wait for a missing Matrix room and opens it on recovery', async () => {
    const { store, ui } = setup()
    ui.syncState = 'ERROR'
    await store.openChat(ROOM)
    expect(h.chat.loadMessages).not.toHaveBeenCalled()
    h.matrix.getRoom.mockReturnValueOnce({})
    ui.syncState = 'PREPARED'
    await Promise.resolve()
    expect(store.activeMeshRoute?.viaMesh).toBe(true)
    expect(h.chat.loadMessages).not.toHaveBeenCalled()
    ui.syncState = 'SYNCING'
    await vi.waitFor(() => expect(h.chat.loadMessages).toHaveBeenCalledWith(ROOM, true))
    expect(h.chat.loadMessages).toHaveBeenCalledTimes(1)
  })

  it('uses the first available route for each new text without resending earlier ones', async () => {
    const { store, ui } = setup()
    const radio = 'c4'.repeat(32)
    h.routes.list.push(
      { contact: BOB, binding: { net: 'meshcore', dest: radio, key: radio } },
      { contact: BOB, binding: { net: 'meshtastic', dest: '01020304' } }
    )
    h.connection.self = { publicKey: 'd5'.repeat(32) }
    h.connection.session = { contacts: new Map([[radio, { publicKey: radio }]]) }
    h.meshtastic.self = { nodeNum: 1 }
    ui.syncState = 'ERROR'
    await store.sendMessage(ROOM, 'first')
    h.reticulum.address = null
    await store.sendMessage(ROOM, 'second')
    h.connection.self = null
    await store.sendMessage(ROOM, 'third')
    expect(h.mesh.send.mock.calls).toEqual([
      [ROUTED, 'first'],
      ['mesh:mc:d5d5d5d5d5d5:u:c4c4c4c4c4c4:owner:' + BOB, 'second'],
      ['mesh:mt:00000001:u:01020304:owner:' + BOB, 'third'],
    ])
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
  })

  it('blocks forced mesh after disconnect until the user switches back', async () => {
    const { store, ui } = setup()
    ui.activeChatId = ROOM
    ui.syncState = 'SYNCING'
    store.toggleMeshRoute(ROOM)
    h.mesh.canSend.mockReturnValue(false)
    expect(store.activeMeshRoute).toMatchObject({ blocked: true, forced: true })
    expect(await store.sendMessage(ROOM, 'keep')).toBe(false)
    expect(h.mesh.send).not.toHaveBeenCalled()
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
    store.toggleMeshRoute(ROOM)
    await store.sendMessage(ROOM, 'release')
    expect(h.chat.sendMessage).toHaveBeenCalledWith(ROOM, 'release')
  })

  it('does not move a pending send to Matrix when connectivity changes', async () => {
    const { store, ui } = setup()
    ui.syncState = 'ERROR'
    const pending = store.sendMessage(ROOM, 'pending')
    h.reticulum.address = null
    ui.syncState = 'SYNCING'
    expect(await pending).toBe(false)
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
    expect(h.mesh.send).not.toHaveBeenCalled()
  })

  it('forgets the Matrix outbox copy only after an explicit retry is queued on mesh', async () => {
    const { store, ui } = setup()
    ui.syncState = 'ERROR'
    h.chat.messages[ROOM] = [
      {
        id: 'failed',
        type: 'text',
        status: 'failed',
        text: 'try',
        delivery: { txnId: 'draft', uncertain: false },
      },
    ]
    h.mesh.send.mockResolvedValueOnce({ ok: false })
    await store.retryMessage(ROOM, 'failed')
    expect(h.chat.discardMessage).not.toHaveBeenCalled()
    await Promise.all([store.retryMessage(ROOM, 'failed'), store.retryMessage(ROOM, 'failed')])
    expect(h.chat.discardMessage).toHaveBeenCalledExactlyOnceWith(ROOM, 'failed')
    expect(h.mesh.send).toHaveBeenCalledTimes(2)
    expect(h.chat.retryMessage).not.toHaveBeenCalled()
    ui.syncState = 'SYNCING'
    await store.retryMessage(ROUTED, 'mesh-failure')
    expect(h.mesh.retry).toHaveBeenCalledWith(
      ROUTED,
      'mesh-failure',
      expect.any(Function),
      expect.any(Function)
    )
    expect(h.chat.sendMessage).not.toHaveBeenCalled()
  })

  it('does not duplicate a Matrix send still pending in the SDK on the radio', async () => {
    const { store, ui } = setup()
    ui.syncState = 'ERROR'
    const id = '~' + ROOM + ':txn'
    h.chat.messages[ROOM] = [{ id, type: 'text', status: 'failed', text: 'pending' }]
    h.matrix.getClient.mockReturnValueOnce({ getUserId: () => 'me' })
    h.matrix.getRoom.mockReturnValueOnce({ getEventForTxnId: () => ({ status: 'sending' }) })
    await store.retryMessage(ROOM, id)
    expect(h.mesh.send).not.toHaveBeenCalled()
    expect(h.chat.retryMessage).not.toHaveBeenCalled()
    expect(h.chat.discardMessage).not.toHaveBeenCalled()
  })
})
