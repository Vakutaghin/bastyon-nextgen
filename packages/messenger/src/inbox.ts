import {
  createClient,
  ClientEvent,
  SyncState,
  type MatrixClient,
  type Room,
  type MatrixEvent,
} from 'matrix-js-sdk'
import { mediaKind, readAttachment, sendAttachment } from './inbox-media'
import { groupInfo, prepareGroup, requireGroup, trio, type Trio } from './group'
import {
  sealGroup,
  findCommonKeyStateEvent,
  decryptGroupCommonKey,
  isGroupEncryptedContent,
} from './group-encryption'
import { decryptTextWithSecret } from './group-text'
import { loginWithRegistration } from './login'
import {
  addressOf,
  sendDirect,
  type DirectTransport,
  directPeer,
  encryptedText,
  getMatrixId,
  matrixId,
  prepareDirect,
  requireDirect,
} from './direct'
import { checkPeerKeys, normalizeKeys } from './key-pinning'
import { PcryptoService, type UserPrivate, type User } from './pcrypto'

type Profile = { address: string; id: number; k: string; name?: string }
type Options = {
  owner: string
  password: string
  keys: UserPrivate[]
  current: () => boolean
  profiles: (addresses: string[]) => Promise<Profile[]>
}
const domain = 'matrix.pocketnet.app'
const baseUrl = 'https://' + domain
const failure = () => new Error('chat_not_ready')

/** A WebView owns one in-memory session. No SDK client, keys or tokens cross the UI contract. */
export function createInbox({ owner, password, keys, current, profiles }: Options) {
  const me = matrixId(owner, domain)
  const service = new PcryptoService(keys, me)
  let closed = false
  let active: MatrixClient | undefined
  let connection: Promise<MatrixClient> | undefined
  const check = () => {
    if (closed || !current()) throw new Error('permission_denied')
  }
  function stop() {
    const previous = active
    connection = undefined
    active = undefined
    if (previous) {
      previous.stopClient()
      void previous.logout(true).catch(() => undefined)
    }
  }
  async function connect() {
    check()
    const login = createClient({ baseUrl, localTimeoutMs: 30000 })
    const result = await loginWithRegistration(login, getMatrixId(me), password, 'Barteron')
    if (!result?.access_token) throw failure()
    const client = createClient({
      baseUrl,
      userId: result.user_id,
      accessToken: result.access_token,
      deviceId: result.device_id,
      timelineSupport: true,
    })
    active = client
    check()
    if (result.user_id !== me) throw failure()
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => finish(false), 45000)
      function finish(ok: boolean) {
        clearTimeout(timer)
        client.off(ClientEvent.Sync, sync)
        if (ok) resolve()
        else reject(failure())
      }
      function sync(state: SyncState) {
        if (state === SyncState.Syncing) finish(true)
        else if (state === SyncState.Stopped || state === SyncState.Error) finish(false)
      }
      client.on(ClientEvent.Sync, sync)
      client
        .startClient({ initialSyncLimit: 50, disablePresence: true, lazyLoadMembers: false })
        .catch(() => finish(false))
    })
    check()
    return client
  }
  async function live() {
    check()
    if (active && active.getSyncState() === SyncState.Stopped) stop()
    const c = await (connection ??= connect().catch((error) => {
      stop()
      throw error
    }))
    check()
    if (c !== active || c.getSyncState() !== SyncState.Syncing) throw failure()
    return c
  }
  function scope(c: MatrixClient) {
    return () => {
      check()
      if (c !== active || c.getSyncState() !== SyncState.Syncing) throw failure()
    }
  }
  const seen = new Map<string, string>()
  function lastEventId(room: Room) {
    const events = room.getLiveTimeline().getEvents()
    return events[events.length - 1]?.getId()
  }
  function describe(room: Room) {
    const group = groupInfo(room, me)
    if (group)
      return {
        id: room.roomId,
        group,
        address: group.ids
          .filter((id) => id !== me)
          .map((id) => addressOf(id, domain))
          .join(', '),
        name: 'Barteron',
        state: group.state,
        at: room.getLastActiveTimestamp(),
        unread: seen.get(room.roomId) === lastEventId(room) ? 0 : room.getUnreadNotificationCount(),
      }
    const info = directPeer(room, me)
    if (!info) return null
    const address = addressOf(info.peer, domain)
    if (!address || !/^[1-9A-HJ-NP-Za-km-z]{26,36}$/.test(address)) return null
    return {
      id: room.roomId,
      address,
      group: undefined,
      state: info.state,
      at: room.getLastActiveTimestamp(),
      name: known.get(address)?.name,
      unread: seen.get(room.roomId) === lastEventId(room) ? 0 : room.getUnreadNotificationCount(),
    }
  }
  function dialogs(c: MatrixClient) {
    return c
      .getRooms()
      .map(describe)
      .filter((row): row is NonNullable<typeof row> => !!row)
      .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
  }
  function identify(c: MatrixClient, id: string) {
    const room = c.getRoom(id)
    const row = room && describe(room)
    if (!room || !row) throw failure()
    return { ...row, room, peer: row.group ? '' : matrixId(row.address, domain) }
  }

  const known = new Map<string, { name: string; users: User[]; until: number }>()
  async function participants(address: string) {
    check()
    const cached = known.get(address)
    if (cached && cached.until > Date.now()) return cached
    const rows = await profiles([owner, address])
    check()
    const users = [owner, address].map((a) => {
      const row = rows.find((p) => p.address === a)
      const published = normalizeKeys(row?.k || '')
      const parsed = published.split(',')
      if (
        !row ||
        !Number.isSafeInteger(Number(row.id)) ||
        parsed.length !== 12 ||
        parsed.some((k) => !/^0[23][0-9a-f]{64}$/i.test(k))
      )
        throw new Error('recipient_keys_missing')
      if (
        a === owner
          ? parsed.some((key, i) => key !== keys[i]?.public)
          : checkPeerKeys(owner, address, published) === 'changed'
      )
        throw new Error('chat_keys_changed')
      return { id: matrixId(a, domain), keys: parsed, dbId: Number(row.id) }
    })
    const result = {
      users,
      name: rows.find((p) => p.address === address)?.name || address,
      until: Date.now() + 60000,
    }
    known.set(address, result)
    return result
  }
  async function open(address: string, reinvite = false, roomId?: string) {
    if (!/^[1-9A-HJ-NP-Za-km-z]{26,36}$/.test(address) || address === owner)
      throw new Error('chat_no_users')
    const c = await live()
    await participants(address)
    const peer = matrixId(address, domain)
    return prepareDirect(
      c,
      peer,
      scope(c),
      async () => {
        if (roomId) return roomId
        const rows = dialogs(c).filter((row) => row.address === address)
        for (const state of ['active', 'incoming', 'departed']) {
          const found = rows.find((row) => row.state === state)
          if (found) return found.id
        }
        return null
      },
      reinvite
    )
  }

  async function groupUsers(group: Trio) {
    const pairs = await Promise.all(
      group.ids.filter((id) => id !== me).map((id) => participants(addressOf(id, domain)))
    )
    return [pairs[0]!.users[0]!, ...pairs.map((p) => p.users[1]!)]
  }
  async function openGroup(addresses: string[], context: unknown, reinvite = false) {
    const c = await live()
    const group = trio(c, addresses, context)
    await groupUsers(group)
    return prepareGroup(c, group, scope(c), reinvite)
  }
  const decoded = new WeakMap<MatrixEvent, string>()
  async function history(id: string, older = false) {
    const c = await live()
    const row = identify(c, id)
    const { room, peer, address } = row
    if (row.state === 'incoming') throw failure()
    if (older) await c.scrollback(room, 40)
    const { name, users } = row.group
      ? { name: 'Barteron', users: await groupUsers(row.group) }
      : await participants(address)
    const messages = []
    for (const event of room.getLiveTimeline().getEvents()) {
      const sender = event.getSender()
      const key = event.getId()
      if (
        !key ||
        event.status ||
        event.getType() !== 'm.room.message' ||
        event.isRedacted() ||
        !sender ||
        !users.some((user) => user.id === sender)
      )
        continue
      const content = event.getContent()
      if (content['m.relates_to']?.rel_type === 'm.replace') continue
      let text = decoded.get(event)
      if (
        !text &&
        row.group &&
        isGroupEncryptedContent({ hash: content.hash, body: content.body })
      ) {
        const state = findCommonKeyStateEvent(room, getMatrixId(sender), content.hash)
        if (state?.getSender?.() === sender) {
          const secret = await decryptGroupCommonKey(service, state, users)
          if (secret)
            text = await decryptTextWithSecret(content.body, secret).catch(() => undefined)
          if (text) decoded.set(event, text)
        }
      } else if (!row.group && !text && content.msgtype === 'm.encrypted' && !content.hash) {
        text =
          (await service
            .decryptEvent(
              {
                sender,
                content: { body: content.body, block: content.block, version: content.version },
              },
              users
            )
            .catch(() => null)) ?? undefined
        if (text) decoded.set(event, text)
      } else if (!row.group && content.msgtype === 'm.text' && typeof content.body === 'string')
        text = content.body
      messages.push({
        sender: row.group ? addressOf(sender, domain) : undefined,
        id: key,
        mine: sender === me,
        text: text ?? null,
        media: mediaKind(content),
        at: event.getTs(),
      })
    }
    scope(c)()
    if (identify(c, id).peer !== peer) throw failure()
    const last = lastEventId(room)
    if (last) seen.set(id, last)
    return { messages, name, older: !!room.oldState.paginationToken, state: row.state, address }
  }
  const sending = new Map<string, Promise<{ event_id: string }>>()
  async function readMedia(id: string, eventId: string, signal: AbortSignal) {
    const c = await live()
    const row = identify(c, id)
    if (row.state === 'incoming') throw failure()
    const event = row.room
      .getLiveTimeline()
      .getEvents()
      .find((e) => e.getId() === eventId)
    const sender = event?.getSender()
    if (!event || !sender || event.isRedacted() || event.getType() !== 'm.room.message')
      throw failure()
    const users = row.group ? await groupUsers(row.group) : (await participants(row.address)).users
    scope(c)()
    const blob = await readAttachment(baseUrl, event.getContent(), sender, users, service, signal)
    scope(c)()
    if (event.isRedacted() || identify(c, id).peer !== row.peer) throw failure()
    return blob
  }
  async function send(id: string, text: string | File) {
    if (typeof text === 'string' && !text.trim()) throw new Error('chat_empty_content')
    const c = await live()
    const { peer, address, group } = identify(c, id)
    const deliver = async () => {
      if (group) {
        const ready = () => {
          scope(c)()
          requireGroup(c, id, group)
        }
        ready()
        const users = await groupUsers(group)
        if (typeof text !== 'string') return sendAttachment(c, id, text, users, service, ready)
        const payload = await sealGroup(
          c.getRoom(id)!,
          service,
          users,
          me,
          text,
          (key, content) => {
            ready()
            return (
              c as unknown as {
                sendStateEvent(
                  id: string,
                  type: string,
                  content: unknown,
                  key: string
                ): Promise<unknown>
              }
            ).sendStateEvent(id, 'm.room.encryption', content, key)
          },
          true
        )
        ready()
        const result = await (c as unknown as DirectTransport).sendEvent(
          id,
          'm.room.message',
          { msgtype: 'm.encrypted', ...payload },
          c.makeTxnId()
        )
        if (!result?.event_id) throw new Error('chat_no_receipt')
        return result
      }
      requireDirect(c, id, peer)
      const { users } = await participants(address)
      if (typeof text !== 'string')
        return sendAttachment(c, id, text, users, service, () => {
          scope(c)()
          requireDirect(c, id, peer)
        })
      const payload = await encryptedText(service, text, users, 10)
      scope(c)()
      requireDirect(c, id, peer)
      const result = await sendDirect(c as unknown as DirectTransport, id, payload, c.makeTxnId())
      if (!result?.event_id) throw new Error('chat_no_receipt')
      return result
    }
    if (sending.has(id)) throw new Error('chat_busy')
    const job = deliver().finally(() => sending.delete(id))
    sending.set(id, job)
    return job
  }
  return {
    open,
    openGroup,
    history,
    send,
    readMedia,
    async list() {
      return dialogs(await live())
    },
    async accept(id: string) {
      const c = await live()
      const row = identify(c, id)
      if (row.group) {
        await groupUsers(row.group)
        return prepareGroup(c, row.group, scope(c), row.state === 'departed', id)
      }
      return open(row.address, row.state === 'departed', id)
    },
    close() {
      closed = true
      stop()
      known.clear()
      seen.clear()
      keys.length = 0
      password = ''
    },
  }
}
