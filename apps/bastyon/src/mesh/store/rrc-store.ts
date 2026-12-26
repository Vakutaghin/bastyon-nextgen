import { defineStore } from 'pinia'
import { ref, watch, onScopeDispose } from 'vue'
import { RNS_CONFIG_PREFIX } from '@/blockchain/constants/storage'
import { useReticulumStore } from './reticulum-store'
import { useMeshChatStore } from './mesh-chat-store'
import { meshErrorCode } from './radio-common'
import { nomadRequest } from '../reticulum/rns-api'
import { channelDialogId } from '../ids'

interface Event {
  kind: number
  id: string
  room: string
  body: string
  src: string
  nick: string
  members: string[]
}
interface Hub {
  hash: string
  nick: string
  auto: boolean
  online: boolean
  pending: boolean
  error: string
  joined: string[]
  known: string[]
  members: Record<string, string>
  topics: Record<string, string>
  notices: string[]
  mentions: string[]
  retry: number
  resume: string[]
  epoch: number
}
export function rrcAddress(raw: string) {
  const m =
    /^(?:(?:rrc|rrc\.hub\.session)@\/?|rrc:\/\/)?([a-f0-9]{32})(?::rrc\.hub)?(?:\/#?([^/\s]{1,64}))?$/i.exec(
      raw.trim()
    )
  return m ? { hub: m[1]!.toLowerCase(), room: m[2]?.toLowerCase() ?? '' } : null
}
function channel(hash: string, room: string) {
  return {
    id: hash + '.' + encodeURIComponent(room),
    name: `RRC · #${room} · ${hash.slice(0, 8)}`,
    kind: 'public' as const,
  }
}
function fresh(hash: string, nick: string, auto: boolean): Hub {
  return {
    hash,
    nick,
    auto,
    online: false,
    pending: false,
    error: '',
    joined: [],
    known: [],
    members: {},
    topics: {},
    notices: [],
    mentions: [],
    retry: 0,
    resume: [],
    epoch: 0,
  }
}
function valid(room: string) {
  return (
    !!room &&
    !/[\s/]/.test(room) &&
    new TextEncoder().encode(room).length <= 64 &&
    !(room in Object.prototype)
  )
}

export const useRrcStore = defineStore('rrc', () => {
  const rns = useReticulumStore()
  const hubs = ref<Hub[]>([])
  const key = () => RNS_CONFIG_PREFIX + 'RRC_' + rns.profile
  function save() {
    if (!rns.identityHash || !rns.profile) return
    try {
      localStorage.setItem(
        key(),
        JSON.stringify(
          hubs.value.map(({ hash, nick, auto, known, resume }) => ({
            hash,
            nick,
            auto,
            known,
            resume: auto ? resume : [],
          }))
        )
      )
    } catch {
      /* session only */
    }
  }
  function active(h: Hub) {
    return hubs.value.includes(h) && rns.status === 'running' && !!rns.identityHash && !!rns.profile
  }
  async function request<T>(h: Hub, op: string, args: Record<string, unknown> = {}) {
    if (!active(h)) throw Error('rns_not_running')
    const result = await nomadRequest<T>(rns.identityHash!, op, {
      hub: h.hash,
      nick: h.nick,
      ...args,
    })
    if (!active(h)) throw Error('rns_not_running')
    return result
  }
  function send(h: Hub, kind: number, room = '', text = '') {
    return request<{ id: string }>(h, 'send', { kind, room, text })
  }
  function locate(id: string) {
    for (const h of hubs.value) {
      if (!h.online || !active(h)) continue
      for (const room of h.joined)
        if (channelDialogId('rrc', rns.identityHash!, channel(h.hash, room).id) === id)
          return { h, room }
    }
  }
  async function sendMessage(id: string, text: string) {
    const match = locate(id)
    if (!match) throw Error('not_connected')
    const action = text.startsWith('/me ')
    await send(match.h, action ? 22 : 20, match.room, action ? text.slice(4) : text)
  }
  async function join(h: Hub, room: string, password = '') {
    room = room.trim().replace(/^#/, '').toLowerCase()
    if (!valid(room)) throw Error('bad_args')
    if (!h.joined.includes(room) && h.joined.length >= 32) throw Error('bad_args')
    await send(h, 10, room, password)
  }
  async function connect(hash: string, nick: string, auto: boolean, room = '', password = '') {
    if (!/^[a-f0-9]{32}$/.test(hash)) throw Error('bad_address')
    let h = hubs.value.find((v) => v.hash === hash)
    if (!h) {
      if (hubs.value.length >= 8) throw Error('bad_args')
      hubs.value.push(fresh(hash, nick, auto))
      h = hubs.value[hubs.value.length - 1]!
    }
    if (h.pending) throw Error('busy')
    const epoch = h.epoch
    Object.assign(h, { nick, auto, pending: true, error: '' })
    save()
    try {
      if (!h.online) {
        await request(h, 'connect')
        if (epoch !== h.epoch) {
          await request(h, 'disconnect').catch(() => {})
          return
        }
        h.online = true
        await send(h, 20, '', '/list')
        if (auto)
          for (const saved of h.resume) {
            if (epoch !== h.epoch) return
            if (saved !== room) await join(h, saved)
          }
      }
      if (room && epoch === h.epoch) await join(h, room, password)
    } catch (e) {
      h.error = meshErrorCode(e)
      h.retry = Date.now() + 15000
    } finally {
      h.pending = false
    }
  }
  async function disconnect(h: Hub, forget = false) {
    h.auto = false
    h.online = false
    h.joined = []
    h.resume = []
    h.epoch++
    save()
    await request(h, 'disconnect').catch(() => {})
    if (forget) hubs.value = hubs.value.filter((item) => item !== h)
    save()
  }
  function notice(h: Hub, text: string) {
    const who = /^members in (.+?): (.*)$/i.exec(text)
    if (who && valid(who[1]!)) h.members[who[1]!] = who[2]!
    for (const line of text.split('\n')) {
      const m = /^ {2}(\S+)(?: - (.*))?$/.exec(line)
      if (m && valid(m[1]!)) {
        if (!h.known.includes(m[1]!) && h.known.length < 100) h.known.push(m[1]!)
        h.topics[m[1]!] = m[2] ?? ''
      }
    }
    h.notices = [...h.notices, text].slice(-6)
  }
  async function receive(h: Hub, e: Event) {
    const room = e.room.toLowerCase()
    if (e.kind === 21 || e.kind === 40) {
      notice(h, e.body)
      return
    }
    if (!valid(room)) return
    const owner = rns.identityHash!
    const ch = channel(h.hash, room)
    if (e.kind === 11) {
      if (!h.joined.includes(room)) {
        h.joined.push(room)
        if (!h.known.includes(room)) h.known.push(room)
        if (!h.resume.includes(room) && h.resume.length < 32) h.resume.push(room)
        save()
        await useMeshChatStore().ensureRrcDialog(owner, ch)
      }
      await send(h, 20, room, '/who ' + room)
    } else if (e.kind === 13) {
      if (e.members.includes(owner) || e.src === owner) {
        forgetRoom(h, room)
      } else if (h.joined.includes(room)) await send(h, 20, room, '/who ' + room)
    } else if ([20, 22].includes(e.kind) && h.joined.includes(room) && e.src !== owner && e.body) {
      if (
        h.nick &&
        e.body.toLowerCase().includes('@' + h.nick.toLowerCase()) &&
        !h.mentions.includes(room)
      )
        h.mentions.push(room)
      await useMeshChatStore().receiveRrc({
        network: 'rrc',
        selfKey: owner,
        kind: 'channel',
        channel: ch,
        dialogName: ch.name,
        senderKey: e.src,
        senderName: e.nick || e.src.slice(0, 12),
        senderTs: Math.floor(Date.now() / 1000),
        text: e.kind === 22 ? '* ' + e.body : e.body,
        uniq: e.src + '/' + e.id,
        hops: null,
        snr: null,
      })
    }
  }
  async function poll(h: Hub) {
    if (h.pending || !active(h)) return
    if (!h.online) {
      if (h.auto && Date.now() >= h.retry) await connect(h.hash, h.nick, true)
      return
    }
    h.pending = true
    try {
      const { events } = await request<{ events: Event[] }>(h, 'poll')
      for (const event of events) if (active(h) && h.online) await receive(h, event)
    } catch (e) {
      h.error = meshErrorCode(e)
      h.online = false
      h.joined = []
      h.retry = Date.now() + 15000
    } finally {
      h.pending = false
    }
  }
  let timer: ReturnType<typeof setInterval> | undefined
  watch(
    () => (rns.status === 'running' && rns.profile ? rns.identityHash : null),
    (owner) => {
      clearInterval(timer)
      hubs.value = []
      if (!owner) return
      try {
        const saved: Hub[] = JSON.parse(localStorage.getItem(key()) || '[]')
        for (const item of saved.slice(0, 8)) {
          if (!/^[a-f0-9]{32}$/.test(item.hash)) continue
          const h = fresh(item.hash, item.nick, item.auto === true)
          h.known = item.known.filter(valid).slice(0, 100)
          if (h.auto && Array.isArray(item.resume))
            h.resume = item.resume.filter(valid).slice(0, 32)
          hubs.value.push(h)
        }
      } catch {
        /* corrupt local settings */
      }
      timer = setInterval(() => {
        for (const h of hubs.value) void poll(h)
      }, 1200)
    },
    { immediate: true, flush: 'sync' }
  )
  onScopeDispose(() => clearInterval(timer))
  async function leave(h: Hub, room: string) {
    await send(h, 12, room)
    forgetRoom(h, room)
  }
  function forgetRoom(h: Hub, room: string) {
    h.joined = h.joined.filter((r) => r !== room)
    h.resume = h.resume.filter((r) => r !== room)
    h.mentions = h.mentions.filter((r) => r !== room)
    save()
  }
  return {
    hubs,
    connect,
    disconnect,
    leave,
    save,
    send,
    join,
    channel,
    sendMessage,
    joined: (id: string) => !!locate(id),
  }
})
