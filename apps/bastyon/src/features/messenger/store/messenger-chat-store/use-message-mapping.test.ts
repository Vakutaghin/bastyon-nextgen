import { MatrixEvent } from 'matrix-js-sdk'
import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'

const mesh = vi.hoisted(() => ({
  learn: vi.fn(),
  receiveRevocation: vi.fn(),
  restoreAck: vi.fn(),
  direct: true,
  count: 2,
}))
vi.mock('@/mesh/store/mesh-routes-store', () => ({ useMeshRoutesStore: () => mesh }))
vi.mock('@/i18n', () => ({ t: (k: string) => k }))
vi.mock('../../services/matrix-service', () => ({
  matrixService: {
    // baseUrl задаёт доверенный origin медиа (S34): всё, что не на https://hs, отбрасывается.
    getRoom: () => ({
      tetatet: mesh.direct,
      getInvitedAndJoinedMemberCount: () => mesh.count,
      getJoinedMembers: () => [{ userId: '@me:pocketnet' }, { userId: '@pabc:pocketnet' }],
    }),
    getClient: () => ({
      getUserId: () => '@me:pocketnet',
      baseUrl: 'https://hs',
      mxcUrlToHttp: (u: string) => `https://hs/media/${u.slice(6)}`,
    }),
  },
}))
vi.mock('../../services/group-encryption', () => ({
  isGroupEncryptedContent: (c: { msgtype?: string }) => c.msgtype === 'm.group.encrypted',
}))

import { useMessageMapping } from './use-message-mapping'
import { ENCRYPTED_MESSAGE_PLACEHOLDER } from '../consts'

// Минимальный matrix-event в форме, которую понимают хелперы getEvent*.
function mxEvent(type: string, content: Record<string, unknown>) {
  return {
    event_id: '$e1',
    room_id: '!room:pocketnet',
    sender: '@pabc:pocketnet',
    origin_server_ts: 1,
    type,
    content,
    getId: () => '$e1',
    getRoomId: () => '!room:pocketnet',
    getSender: () => '@pabc:pocketnet',
    getTs: () => 1,
    getType: () => type,
    getContent: () => content,
  } as never
}

/** Тело зашифрованного личного сообщения: base64 JSON с секретами. */
const secretsBody = (text: string) =>
  btoa(JSON.stringify({ peer: { encrypted: text, nonce: 'n' } }))

function mapping(tryDecrypt: (e: unknown) => Promise<string | null>) {
  const ctx = {
    currentUser: ref({ id: '@me:pocketnet', name: 'me' }),
    profileCache: { userProfiles: {}, fetchProfiles: vi.fn() },
  }
  return useMessageMapping(ctx as never, { tryDecrypt } as never)
}

describe('mapEventToMessage — нерасшифрованное сообщение (P3-2)', () => {
  it('m.room.encrypted с непустым body (legacy hex) при сбое дешифровки → плейсхолдер, не шифротекст', async () => {
    const { mapEventToMessage } = mapping(async () => null)
    const msg = await mapEventToMessage(
      mxEvent('m.room.encrypted', { msgtype: 'm.text', body: 'deadbeefcafe0011' })
    )
    expect(msg?.text).toBe(ENCRYPTED_MESSAGE_PLACEHOLDER)
  })

  it('content события не меняется: у своего только что отправленного он ещё уйдёт на сервер', async () => {
    // Раньше сюда дописывался info.secrets, и личное сообщение уходило с
    // лишней копией шифротекста.
    const body = btoa(JSON.stringify({ peer: { encrypted: 'x', nonce: 'n' } }))
    const content = { msgtype: 'm.encrypted', body, block: 10, version: 2 }
    const before = JSON.stringify(content)
    const { mapEventToMessage } = mapping(async () => 'Привет')
    const msg = await mapEventToMessage(mxEvent('m.room.message', content))
    expect(msg?.text).toBe('Привет')
    expect(JSON.stringify(content)).toBe(before)
  })

  it('body с секретами (base64 JSON) при сбое дешифровки → плейсхолдер', async () => {
    const body = btoa(JSON.stringify({ encrypted: 'x', keys: 'k', cipher: 'c' }))
    const { mapEventToMessage } = mapping(async () => null)
    const msg = await mapEventToMessage(mxEvent('m.room.message', { msgtype: 'm.text', body }))
    expect(msg?.text).toBe(ENCRYPTED_MESSAGE_PLACEHOLDER)
  })

  it('skipDecryption: короткий hex-шифротекст не показывается как текст', async () => {
    const { mapEventToMessage } = mapping(async () => 'never called')
    const msg = await mapEventToMessage(
      mxEvent('m.room.encrypted', { msgtype: 'm.text', body: 'abcd1234' }),
      true
    )
    expect(msg?.text).toBe(ENCRYPTED_MESSAGE_PLACEHOLDER)
  })

  it('успешная дешифровка отдаёт текст', async () => {
    const { mapEventToMessage } = mapping(async () =>
      JSON.stringify({ msgtype: 'm.text', body: 'hi' })
    )
    const msg = await mapEventToMessage(
      mxEvent('m.room.encrypted', { msgtype: 'm.text', body: 'deadbeef' })
    )
    expect(msg?.text).toBe('hi')
  })
})

describe('mapEventToMessage — медиа и транзакции (K3)', () => {
  const secrets = { keys: 'wrapped', block: 10 }

  it('m.image → type image, url http, info с секретами; tryDecrypt не зовётся, hex в text не попадает', async () => {
    const tryDecrypt = vi.fn(async () => 'deadbeef'.repeat(8))
    const { mapEventToMessage } = mapping(tryDecrypt)
    const msg = await mapEventToMessage(
      mxEvent('m.room.message', {
        msgtype: 'm.image',
        body: 'cat.jpg',
        url: 'mxc://hs/img',
        info: { mimetype: 'image/jpeg', w: 1, h: 2, size: 3, secrets },
      })
    )
    expect(tryDecrypt).not.toHaveBeenCalled()
    expect(msg).toMatchObject({ type: 'image', url: 'https://hs/media/hs/img', text: 'cat.jpg' })
    expect(msg?.info).toMatchObject({ secrets, name: 'cat.jpg', w: 1, h: 2 })
  })

  it('m.video → type video с posterUrl; m.file legacy-JSON → type file с именем/размером', async () => {
    const { mapEventToMessage } = mapping(async () => null)
    const video = await mapEventToMessage(
      mxEvent('m.room.message', {
        msgtype: 'm.video',
        body: 'v.mp4',
        url: 'mxc://hs/v',
        info: { thumbnail_url: 'mxc://hs/p', secrets },
      })
    )
    expect(video).toMatchObject({ type: 'video', url: 'https://hs/media/hs/v' })
    expect(video?.info?.posterUrl).toBe('https://hs/media/hs/p')

    const body = JSON.stringify({
      name: 'doc.pdf',
      type: 'application/pdf',
      size: 9,
      url: 'https://hs/f',
      secrets,
    })
    const file = await mapEventToMessage(
      mxEvent('m.room.message', { msgtype: 'm.file', body, info: {} })
    )
    expect(file).toMatchObject({ type: 'file', url: 'https://hs/f', text: 'doc.pdf' })
    expect(file?.info).toMatchObject({
      name: 'doc.pdf',
      mimetype: 'application/pdf',
      size: 9,
      secrets,
    })
  })

  it('медиа не теряется в превью (skipDecryption) и без текста не отбрасывается', async () => {
    const { mapEventToMessage } = mapping(async () => null)
    const msg = await mapEventToMessage(
      mxEvent('m.room.message', {
        msgtype: 'm.audio',
        body: '',
        url: 'mxc://hs/a',
        info: { secrets },
      }),
      true
    )
    expect(msg).toMatchObject({ type: 'audio', url: 'https://hs/media/hs/a', text: '' })
  })

  it('S34: абсолютный URL медиа с чужого хоста не попадает в message.url/info', async () => {
    const { mapEventToMessage } = mapping(async () => null)
    const msg = await mapEventToMessage(
      mxEvent('m.room.message', {
        msgtype: 'm.image',
        body: 'track.png',
        url: 'https://evil.example/track.png',
        info: {
          httpUrl: 'https://evil.example/track2.png',
          thumbnail_url: 'https://evil.example/t.png',
        },
      })
    )
    expect(msg?.type).toBe('image')
    expect(msg?.url).toBeFalsy()
    expect(msg?.info).not.toHaveProperty('httpUrl')
    expect(msg?.info).not.toHaveProperty('thumbnail_url')
  })

  it('S33: encrypted=true для E2E-событий, false для открытого m.text', async () => {
    const { mapEventToMessage } = mapping(async () =>
      JSON.stringify({ msgtype: 'm.text', body: 'hi' })
    )
    const enc = await mapEventToMessage(
      mxEvent('m.room.encrypted', { msgtype: 'm.text', body: 'deadbeef' })
    )
    expect(enc?.encrypted).toBe(true)
    const legacy = await mapEventToMessage(
      mxEvent('m.room.message', { msgtype: 'm.encrypted', body: 'deadbeef' })
    )
    expect(legacy?.encrypted).toBe(true)
    const plain = await mapEventToMessage(
      mxEvent('m.room.message', { msgtype: 'm.text', body: 'https://example.org' })
    )
    expect(plain?.encrypted).toBe(false)
  })

  it('m.text с pocketnet_transaction → карточка транзакции', async () => {
    const { mapEventToMessage } = mapping(async () => null)
    const tx = { txid: 'T', amount: 1.5, from: 'A', to: 'B', message: 'hi' }
    const msg = await mapEventToMessage(
      mxEvent('m.room.message', {
        msgtype: 'm.text',
        body: '💎 1.5 PKOIN · hi',
        pocketnet_transaction: tx,
      })
    )
    expect(msg).toMatchObject({ type: 'transaction', text: '💎 1.5 PKOIN · hi' })
    expect(msg?.info?.transaction).toEqual(tx)
  })

  it('зашифрованный перевод: карточка по открытому полю, заметка — из расшифрованного тела', async () => {
    const body = btoa(JSON.stringify({ encrypted: 'x', keys: 'k', cipher: 'c' }))
    const open = { txid: 'T', amount: 1.5, from: 'A', to: 'B' }
    const content = { msgtype: 'm.encrypted', body, block: 10, pocketnet_transaction: open }
    const { mapEventToMessage } = mapping(async () => '💎 1.5 PKOIN · За кофе')
    const msg = await mapEventToMessage(mxEvent('m.room.message', content))
    expect(msg).toMatchObject({ type: 'transaction', text: '💎 1.5 PKOIN · За кофе' })
    expect(msg?.info?.transaction).toEqual({ ...open, message: 'За кофе' })
    expect(open).not.toHaveProperty('message')

    // Без расшифровки (превью) — сумма, а не «зашифровано».
    const preview = await mapping(async () => null).mapEventToMessage(
      mxEvent('m.room.message', { ...content }),
      true
    )
    expect(preview).toMatchObject({ type: 'transaction', text: '💎 1.5 PKOIN' })
  })

  it('перевод из forta.chat (JSON _transfer внутри шифра) → карточка, а не сырой JSON', async () => {
    const forta = { _transfer: true, txId: 'T2', amount: 3, from: 'A', to: 'B', message: 'спасибо' }
    const { mapEventToMessage } = mapping(async () => JSON.stringify(forta))
    const msg = await mapEventToMessage(
      mxEvent('m.room.encrypted', { msgtype: 'm.text', body: 'deadbeef' })
    )
    expect(msg).toMatchObject({ type: 'transaction', text: '💎 3 PKOIN · спасибо' })
    expect(msg?.info?.transaction).toEqual({
      txid: 'T2',
      amount: 3,
      from: 'A',
      to: 'B',
      message: 'спасибо',
    })
  })

  it('медиа внутри расшифрованного m.room.encrypted тоже маппится по msgtype', async () => {
    const inner = { msgtype: 'm.image', body: 'secret.png', url: 'mxc://hs/s', info: { secrets } }
    const { mapEventToMessage } = mapping(async () => JSON.stringify(inner))
    const msg = await mapEventToMessage(
      mxEvent('m.room.encrypted', { msgtype: 'm.text', body: 'deadbeef' })
    )
    expect(msg).toMatchObject({ type: 'image', url: 'https://hs/media/hs/s', text: 'secret.png' })
  })
})

describe('mapEventToMessage — удалённое сообщение', () => {
  it('отметка, кто и когда удалил, вместо пропажи из ленты; расшифровка не нужна', async () => {
    const tryDecrypt = vi.fn()
    const event = {
      ...(mxEvent('m.room.message', {}) as object),
      isRedacted: () => true,
      getUnsigned: () => ({
        redacted_because: { sender: '@me:pocketnet', origin_server_ts: 99 },
      }),
    }
    const m = await mapping(tryDecrypt).mapEventToMessage(event as never)
    expect(m).toMatchObject({
      id: '$e1',
      senderId: '@pabc:pocketnet',
      text: '',
      deleted: { by: '@me:pocketnet', at: 99 },
    })
    expect(tryDecrypt).not.toHaveBeenCalled()
  })

  it('удалённая реакция — не сообщение, в ленте её нет', async () => {
    const event = {
      ...(mxEvent('m.reaction', {}) as object),
      isRedacted: () => true,
      getUnsigned: () => ({ redacted_because: { sender: '@me:pocketnet' } }),
    }
    expect(await mapping(vi.fn()).mapEventToMessage(event as never)).toBeNull()
  })
})

describe('mapEventToMessage — правка сообщения', () => {
  const rel = { 'm.relates_to': { rel_type: 'm.replace', event_id: '$orig' } }
  const raw = (id: string, content: Record<string, unknown>, ts: number) => ({
    event_id: id,
    room_id: '!room:pocketnet',
    type: 'm.room.message',
    sender: '@pabc:pocketnet',
    origin_server_ts: ts,
    content,
  })
  const original = (content: Record<string, unknown>, edit?: Record<string, unknown>) => {
    const event = new MatrixEvent(raw('$orig', content, 1000))
    if (edit) event.makeReplaced(new MatrixEvent(raw('$edit', { ...edit, ...rel }, 2000)))
    return event as never
  }

  it('сама правка — не сообщение', async () => {
    const { mapEventToMessage } = mapping(async () => null)
    const edit = raw('$edit', { msgtype: 'm.text', body: 'новое', ...rel }, 2000)
    expect(await mapEventToMessage(new MatrixEvent(edit) as never)).toBeNull()
    expect(await mapEventToMessage(edit as never)).toBeNull()
  })

  it('прежний клиент: исходное на своём месте и времени, с новым текстом', async () => {
    const tryDecrypt = vi.fn(async (e: unknown) =>
      (e as { event_id?: string }).event_id === '$edit' ? 'новое' : 'старое'
    )
    const { mapEventToMessage } = mapping(tryDecrypt)
    const encrypted = (body: string) => ({ msgtype: 'm.encrypted', body: secretsBody(body) })
    const msg = await mapEventToMessage(original(encrypted('a'), encrypted('b')))
    expect(msg).toMatchObject({ id: '$orig', text: 'новое', timestamp: 1000, editedAt: 2000 })
    // Расшифровывается и кэшируется под id правки, а не исходного.
    expect(tryDecrypt).toHaveBeenCalledTimes(1)
  })

  it('не правили — без отметки', async () => {
    const { mapEventToMessage } = mapping(async () => null)
    const msg = await mapEventToMessage(original({ msgtype: 'm.text', body: 'текст' }))
    expect(msg?.text).toBe('текст')
    expect(msg?.editedAt).toBeUndefined()
  })

  it('правка не расшифровалась — остаётся прежний текст', async () => {
    const { mapEventToMessage } = mapping(async (e) =>
      (e as { event_id?: string }).event_id === '$edit' ? null : 'старое'
    )
    const encrypted = { msgtype: 'm.encrypted', body: secretsBody('a') }
    const msg = await mapEventToMessage(original(encrypted, encrypted))
    expect(msg?.text).toBe('старое')
    expect(msg?.editedAt).toBeUndefined()
  })

  it('ответ остаётся ответом', async () => {
    const { mapEventToMessage } = mapping(async () => null)
    const msg = await mapEventToMessage(
      original(
        {
          msgtype: 'm.text',
          body: 'старое',
          'm.relates_to': { 'm.in_reply_to': { event_id: '$q' } },
        },
        { msgtype: 'm.text', body: 'новое' }
      )
    )
    expect(msg).toMatchObject({ text: 'новое', replyTo: { id: '$q' } })
  })

  it('картинку правка текста не подменяет', async () => {
    const { mapEventToMessage } = mapping(async () => null)
    const image = { msgtype: 'm.image', body: 'a.png', url: 'mxc://hs/1' }
    const msg = await mapEventToMessage(original(image, { msgtype: 'm.text', body: 'подпись' }))
    expect(msg?.type).toBe('image')
  })

  it('правка без исходного — текст для строки списка под id исходного', async () => {
    const { mapEditPreview } = mapping(async () => null)
    const edit = raw('$edit', { msgtype: 'm.text', body: 'новое', ...rel }, 2000)
    expect(await mapEditPreview(new MatrixEvent(edit) as never)).toMatchObject({
      id: '$orig',
      text: 'новое',
      editedAt: 2000,
    })
    expect(await mapEditPreview(original({ msgtype: 'm.text', body: 'x' }))).toBeNull()
  })
})

it('only consumes decrypted direct exchanges with the actual partner', async () => {
  const body = {
    body: 'route',
    bastyonMesh: { v: 1 },
    bastyonMeshRevoke: { v: 1 },
    bastyonMeshAck: { v: 1 },
  }
  const { mapEventToMessage } = mapping(async () => JSON.stringify(body))
  const encrypted = mxEvent('m.room.message', { msgtype: 'm.encrypted', body: secretsBody('test') })
  for (const direct of [false, true]) {
    mesh.direct = direct
    const plain = await mapEventToMessage(mxEvent('m.room.message', { msgtype: 'm.text', ...body }))
    expect(plain?.rawContent?.bastyonMesh).toBeUndefined()
    expect(plain?.rawContent?.bastyonMeshAck).toBeUndefined()
    await mapEventToMessage(encrypted, true)
    if (!direct) await mapEventToMessage(encrypted)
  }
  mesh.count = 3
  await mapEventToMessage(encrypted)
  mesh.count = 2
  expect(mesh.learn).not.toHaveBeenCalled()
  expect(mesh.receiveRevocation).not.toHaveBeenCalled()
  expect(mesh.restoreAck).not.toHaveBeenCalled()
  await mapEventToMessage(encrypted)
  expect(mesh.learn).toHaveBeenCalledWith(
    body.bastyonMesh,
    'matrix',
    expect.objectContaining({ contact: 'pabc' })
  )
  expect(mesh.receiveRevocation).toHaveBeenCalledTimes(1)
  expect(mesh.restoreAck).toHaveBeenCalledWith(body.bastyonMeshAck, 'pabc', false)
})
