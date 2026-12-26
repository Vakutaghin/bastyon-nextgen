/**
 * Поддельное companion-радио MeshCore для тестов и стенда — по поведению
 * прошивки (examples/companion_radio/MyMesh.cpp, src/helpers/BaseChatMesh.cpp):
 * те же кадры байт в байт, тот же ACK (SHA-256 от времени, попытки, текста и
 * ключа отправителя), та же очередь в RAM на 16 сообщений, то же правило
 * «ЛС от узла не из контактов не расшифровать».
 *
 * Радио общаются через `FakeAir`: в нём можно терять пакеты и ACK, чтобы
 * проверить повторы и поздние подтверждения.
 *
 * Только для тестов: в приложение не импортируется.
 */

import { ByteReader, concat, fromHex, fromUtf8z, toHex, u16le, u32le, utf8 } from '../../bytes'
import type { CloseReason, Unsubscribe } from '../../radio/types'
import {
  ADV_TYPE,
  CHANNEL_SECRET_SIZE,
  CMD,
  ERR_CODE,
  MAX_PATH_SIZE,
  MAX_TEXT_LEN,
  NAME_FIELD_SIZE,
  OUT_PATH_UNKNOWN,
  PUB_KEY_SIZE,
  PUSH,
  RESP,
  TXT_TYPE,
} from '../constants'
import type { FrameLink } from '../framing'
import { ed25519 } from '@noble/curves/ed25519'

/** Сколько данных прошивка подписывает за раз (MAX_SIGN_DATA_LEN). */
const MAX_SIGN_DATA = 8192

export interface FakeContact {
  publicKey: string
  type: number
  flags: number
  outPathLen: number
  path?: string
  name: string
  lastAdvert: number
  lat: number
  lon: number
  lastMod: number
}

export interface FakeChannel {
  name: string
  /** 16 байт hex; нули — пустой слот. */
  secret: string
}

const OFFLINE_QUEUE_SIZE = 16
const FIRMWARE_VER_CODE = 13

async function sha256(...parts: Uint8Array[]): Promise<Uint8Array> {
  const data = concat(...parts)
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data.slice().buffer))
}

/** ACK личного сообщения: sha256(время, флаги, текст, ключ отправителя)[0..4]. */
export async function expectedAck(
  timestamp: number,
  attempt: number,
  text: string,
  senderKeyHex: string
): Promise<string> {
  const hash = await sha256(
    u32le(timestamp),
    new Uint8Array([attempt & 3]),
    utf8(text),
    fromHex(senderKeyHex)
  )
  return toHex(hash.slice(0, 4))
}

function fixed(text: string, size: number): Uint8Array {
  const out = new Uint8Array(size)
  out.set(utf8(text).slice(0, size - 1))
  return out
}

function i32(v: number): Uint8Array {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setInt32(0, v | 0, true)
  return out
}

function randomSeed(): Uint8Array {
  const b = new Uint8Array(PUB_KEY_SIZE)
  crypto.getRandomValues(b)
  return b
}

export class FakeAir {
  readonly radios = new Set<FakeCompanion>()
  /** Потерять столько следующих личных сообщений (ни доставки, ни ACK). */
  dropMessages = 0
  /** Потерять столько следующих ACK (сообщение дошло, ответ — нет). */
  dropAcks = 0
  /** Задержка ACK, мс. */
  ackDelayMs = 0

  join(radio: FakeCompanion): void {
    this.radios.add(radio)
  }

  byPrefix(prefix: string, except: FakeCompanion): FakeCompanion | null {
    for (const r of this.radios) if (r !== except && r.publicKey.startsWith(prefix)) return r
    return null
  }
}

export interface FakeCompanionOptions {
  name: string
  protocol?: number
  firmware?: string
  model?: string
  /** Ключ радио как есть — подписывать им радио тогда не умеет. */
  publicKey?: string
  /** Сид Ed25519: ключ радио выводится из него, как у прошивки. */
  seed?: Uint8Array
  /** Прошивка без CMD_SIGN_* (старше 1.7). */
  noSign?: boolean
  maxContacts?: number
  maxChannels?: number
  /** Добавлять объявившиеся узлы в контакты сами (как по умолчанию в прошивке). */
  autoAdd?: boolean
  /** Часы радио, секунды. */
  time?: number
  channels?: FakeChannel[]
}

export class FakeCompanion {
  readonly publicKey: string
  name: string
  contacts: FakeContact[] = []
  channels: FakeChannel[]
  readonly offlineQueue: Uint8Array[] = []
  appName = ''
  appVersion = 0
  time: number
  batteryMv = 4012
  readonly protocol: number
  readonly firmware: string
  readonly model: string
  readonly reject = new Set<number>()
  repeat = false
  power = 22
  rf = [869618, 62500, 8, 8]
  location = 0
  lat = 0
  lon = 0
  flags = 0
  telemetry = 0
  multiAcks = 0
  readonly maxContacts: number
  readonly maxChannels: number
  autoAdd: boolean
  /** Все кадры команд, пришедшие от приложения. */
  readonly received: Uint8Array[] = []
  private readonly toApp = new Set<(frame: Uint8Array) => void>()
  private readonly closeCbs = new Set<(r: CloseReason) => void>()
  private readonly expected = new Map<string, number>()
  private connected = false
  private queueCmds: Promise<void> = Promise.resolve()
  /** Сид ключа радио; нет — подписывать нечем. */
  private readonly seed: Uint8Array | null
  private readonly noSign: boolean
  /** Данные, собранные между SIGN_START и SIGN_FINISH; null — подпись не начата. */
  private signBuffer: Uint8Array | null = null

  constructor(
    protected readonly air: FakeAir | null,
    options: FakeCompanionOptions
  ) {
    this.seed = options.publicKey ? null : (options.seed ?? randomSeed())
    this.publicKey = (options.publicKey ?? toHex(ed25519.getPublicKey(this.seed!))).toLowerCase()
    this.noSign = options.noSign ?? false
    this.name = options.name
    this.protocol = options.protocol ?? FIRMWARE_VER_CODE
    this.firmware = options.firmware ?? 'v1.17.1'
    this.model = options.model ?? 'Heltec V3'
    this.maxContacts = options.maxContacts ?? 100
    this.maxChannels = options.maxChannels ?? 8
    this.autoAdd = options.autoAdd ?? true
    this.time = options.time ?? 1_750_000_000
    const zero = '0'.repeat(CHANNEL_SECRET_SIZE * 2)
    this.channels = Array.from({ length: this.maxChannels }, (_, i) =>
      options.channels?.[i] ? { ...options.channels[i]! } : { name: '', secret: zero }
    )
    air?.join(this)
  }

  // ─── Сторона приложения ───────────────────────────────────────────────────

  /** Соединение, как его видит протокол (кадры без обрамления). */
  connect(kind: FrameLink['kind'] = 'tcp', label = 'fake'): FrameLink {
    this.connected = true
    return {
      kind,
      label,
      send: async (frame) => {
        if (!this.connected) throw new Error('link_not_found: closed')
        this.received.push(frame.slice())
        // Команды по одной, как у прошивки (один буфер кадра).
        this.queueCmds = this.queueCmds.then(() => this.handleCommand(frame))
      },
      onFrame: (cb) => {
        this.toApp.add(cb)
        return () => this.toApp.delete(cb)
      },
      onClose: (cb) => {
        this.closeCbs.add(cb)
        return () => this.closeCbs.delete(cb)
      },
      close: async () => {
        this.connected = false
        this.toApp.clear()
        this.closeCbs.clear()
      },
    }
  }

  /** Устройство пропало (кабель выдернули). */
  drop(reason = 'device_lost: unplugged'): void {
    this.connected = false
    const cbs = [...this.closeCbs]
    this.toApp.clear()
    this.closeCbs.clear()
    for (const cb of cbs) cb(reason)
  }

  get isConnected(): boolean {
    return this.connected
  }

  /**
   * Подписка на кадры для приложения — для стенда поверх потока (TCP, serial).
   * Пока подписка есть, приложение считается подключённым: радио шлёт ему
   * уведомления о сообщениях и ACK.
   */
  onFrameToApp(cb: (frame: Uint8Array) => void): Unsubscribe {
    this.toApp.add(cb)
    this.connected = true
    return () => {
      this.toApp.delete(cb)
      if (this.toApp.size === 0) this.connected = false
    }
  }

  /** Принять кадр команды — для стенда поверх TCP. */
  receiveCommand(frame: Uint8Array): Promise<void> {
    this.received.push(frame.slice())
    this.queueCmds = this.queueCmds.then(() => this.handleCommand(frame))
    return this.queueCmds
  }

  private write(frame: Uint8Array): void {
    // Как настоящее радио: ответ приходит асинхронно.
    const cbs = [...this.toApp]
    setTimeout(() => {
      for (const cb of cbs) cb(frame)
    }, 0)
  }

  private ok(): void {
    this.write(new Uint8Array([RESP.OK]))
  }

  private err(code: number): void {
    this.write(new Uint8Array([RESP.ERR, code]))
  }

  // ─── Команды (MyMesh::handleCmdFrame) ─────────────────────────────────────

  private async handleCommand(frame: Uint8Array): Promise<void> {
    const r = new ByteReader(frame)
    const cmd = r.u8()
    const len = frame.length
    if (this.reject.has(cmd)) return this.err(ERR_CODE.UNSUPPORTED_CMD)
    switch (cmd) {
      case CMD.SET_RADIO_PARAMS: {
        const f = r.u32(),
          b = r.u32(),
          sf = r.u8(),
          cr = r.u8()
        if (
          f < 150000 ||
          f > 2500000 ||
          b < 7000 ||
          b > 500000 ||
          sf < 5 ||
          sf > 12 ||
          cr < 5 ||
          cr > 8
        )
          return this.err(ERR_CODE.ILLEGAL_ARG)
        this.rf = [f, b, sf, cr]
        this.repeat = !!(r.remaining && r.u8())
        return this.ok()
      }
      case CMD.SET_RADIO_TX_POWER: {
        const p = r.i8()
        if (p < -9 || p > 22) return this.err(ERR_CODE.ILLEGAL_ARG)
        this.power = p
        return this.ok()
      }
      case CMD.SET_ADVERT_LATLON: {
        const lat = r.i32(),
          lon = r.i32()
        if (Math.abs(lat) > 90000000 || Math.abs(lon) > 180000000)
          return this.err(ERR_CODE.ILLEGAL_ARG)
        this.lat = lat
        this.lon = lon
        return this.ok()
      }
      case CMD.SET_OTHER_PARAMS: {
        this.flags = r.u8()
        this.autoAdd = !(this.flags & 1)
        this.telemetry = r.u8()
        this.location = r.u8()
        this.multiAcks = r.u8()
        return this.ok()
      }
      case CMD.SHARE_CONTACT: {
        const key = toHex(r.rest())
        const c = this.contacts.find((x) => x.publicKey === key)
        const peer = this.air?.byPrefix(key, this)
        if (!c || !c.lastAdvert || !peer) return this.err(ERR_CODE.NOT_FOUND)
        for (const listener of this.air?.radios ?? [])
          if (listener !== this && listener !== peer) listener.receiveAdvert(peer)
        return this.ok()
      }
      case CMD.SEND_STATUS_REQ:
      case CMD.SEND_TELEMETRY_REQ: {
        if (cmd === CMD.SEND_TELEMETRY_REQ) r.skip(3)
        const key = toHex(r.rest())
        const peer = this.air?.byPrefix(key, this)
        if (!(peer instanceof FakeRepeater)) return this.err(ERR_CODE.NOT_FOUND)
        this.write(concat(new Uint8Array([RESP.SENT, 0]), u32le(4), u32le(40)))
        if (!peer.members.has(this.publicKey)) return
        const status = cmd === CMD.SEND_STATUS_REQ
        const payload = status
          ? concat(
              u16le(peer.batteryMv),
              u16le(peer.queue),
              u16le(-110),
              u16le(-77),
              u32le(41),
              u32le(12),
              u32le(64),
              u32le(520),
              new Uint8Array(18),
              u16le(-9),
              new Uint8Array(12)
            )
          : new Uint8Array([1, 116, 1, 144, 2, 103, 255, 231])
        return this.write(
          concat(
            new Uint8Array([status ? PUSH.STATUS : PUSH.TELEMETRY, 0]),
            fromHex(key.slice(0, 12)),
            payload
          )
        )
      }
      case CMD.SEND_TRACE_PATH: {
        const tag = r.bytesN(4),
          auth = r.bytesN(4),
          flags = r.u8(),
          path = r.rest()
        this.write(concat(new Uint8Array([RESP.SENT, 0]), tag, u32le(40)))
        const count = path.length >> flags
        return this.write(
          concat(
            new Uint8Array([PUSH.TRACE, 0, path.length, flags]),
            tag,
            auth,
            path,
            new Uint8Array(count + 1).fill(246)
          )
        )
      }
      case CMD.DEVICE_QUERY: {
        if (len < 2) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        this.appVersion = r.u8()
        this.write(
          concat(
            new Uint8Array([
              RESP.DEVICE_INFO,
              this.protocol,
              this.maxContacts / 2,
              this.maxChannels,
            ]),
            u32le(123456),
            fixed('20-Sep-2026', 12),
            fixed(this.model, 40),
            fixed(this.firmware, 20),
            new Uint8Array([Number(this.repeat), 0])
          )
        )
        return
      }
      case CMD.APP_START: {
        if (len < 8) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        r.skip(7)
        this.appName = new TextDecoder().decode(r.rest())
        this.write(this.selfInfo())
        return
      }
      case CMD.SEND_TXT_MSG: {
        if (len < 14) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        const txtType = r.u8()
        const attempt = r.u8()
        const ts = r.u32()
        const prefix = toHex(r.bytesN(6))
        const text = new TextDecoder().decode(r.rest())
        const recipient = this.contacts.find((c) => c.publicKey.startsWith(prefix))
        if (!recipient) return this.err(ERR_CODE.NOT_FOUND)
        if (txtType === TXT_TYPE.CLI_DATA && text === 'ver') {
          const server = this.air?.byPrefix(prefix, this)
          this.write(concat(new Uint8Array([RESP.SENT, 0]), u32le(0), u32le(40)))
          if (server instanceof FakeRepeater && server.members.get(this.publicKey)) {
            this.enqueue(
              concat(
                new Uint8Array([RESP.CONTACT_MSG_RECV_V3, 0, 0, 0]),
                fromHex(prefix),
                new Uint8Array([255, TXT_TYPE.CLI_DATA]),
                u32le(this.time),
                utf8(server.firmware)
              )
            )
          }
          return
        }
        if (txtType !== TXT_TYPE.PLAIN) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        if (utf8(text).length > MAX_TEXT_LEN) return this.err(ERR_CODE.TABLE_FULL)
        const flood = recipient.outPathLen === OUT_PATH_UNKNOWN
        const ack = await expectedAck(ts, attempt, text, this.publicKey)
        this.expected.set(ack, Date.now())
        this.write(
          concat(
            new Uint8Array([RESP.SENT, flood ? 1 : 0]),
            fromHex(ack),
            u32le(flood ? 8000 : 3000)
          )
        )
        void this.transmitDirect(recipient, ts, attempt, text, flood)
        return
      }
      case CMD.SEND_LOGIN: {
        if (len < 1 + PUB_KEY_SIZE) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        const key = toHex(r.bytesN(PUB_KEY_SIZE))
        const password = new TextDecoder().decode(r.rest())
        const room = this.contacts.find((c) => c.publicKey === key)
        if (!room) return this.err(ERR_CODE.NOT_FOUND)
        const flood = room.outPathLen === OUT_PATH_UNKNOWN
        this.write(
          concat(new Uint8Array([RESP.SENT, flood ? 1 : 0]), fromHex(key.slice(0, 8)), u32le(4000))
        )
        const server = this.air?.byPrefix(key.slice(0, 12), this)
        if (server instanceof FakeRoomServer || server instanceof FakeRepeater) {
          setTimeout(() => server.handleLogin(this, password), 0)
        }
        return
      }
      case CMD.SEND_CHANNEL_TXT_MSG: {
        const txtType = r.u8()
        const index = r.u8()
        const ts = r.u32()
        const text = new TextDecoder().decode(r.rest())
        if (txtType !== TXT_TYPE.PLAIN) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        const channel = this.channels[index]
        if (!channel || /^0+$/.test(channel.secret)) return this.err(ERR_CODE.NOT_FOUND)
        // BaseChatMesh::sendGroupMessage: «имя: текст», длиннее 160 байт — обрезка.
        const prefix = `${this.name}: `
        let full = prefix + text
        while (utf8(full).length > MAX_TEXT_LEN) full = full.slice(0, -1)
        this.ok()
        this.broadcastChannel(channel.secret, ts, full)
        return
      }
      case CMD.GET_CONTACTS: {
        const since = len >= 5 ? r.u32() : 0
        this.write(concat(new Uint8Array([RESP.CONTACTS_START]), u32le(this.contacts.length)))
        let mostRecent = 0
        for (const c of this.contacts) {
          if (c.lastMod > since) {
            this.write(this.contactFrame(RESP.CONTACT, c))
            mostRecent = Math.max(mostRecent, c.lastMod)
          }
        }
        this.write(concat(new Uint8Array([RESP.END_OF_CONTACTS]), u32le(mostRecent)))
        return
      }
      case CMD.GET_CONTACT_BY_KEY: {
        const key = toHex(r.bytesN(PUB_KEY_SIZE))
        const c = this.contacts.find((x) => x.publicKey === key)
        if (!c) return this.err(ERR_CODE.NOT_FOUND)
        this.write(this.contactFrame(RESP.CONTACT, c))
        return
      }
      case CMD.SET_ADVERT_NAME: {
        this.name = new TextDecoder().decode(r.rest()).slice(0, NAME_FIELD_SIZE - 1)
        this.ok()
        return
      }
      case CMD.GET_DEVICE_TIME:
        this.write(concat(new Uint8Array([RESP.CURR_TIME]), u32le(this.time)))
        return
      case CMD.SET_DEVICE_TIME: {
        const secs = r.u32()
        if (secs >= this.time) {
          this.time = secs
          this.ok()
        } else {
          this.err(ERR_CODE.ILLEGAL_ARG)
        }
        return
      }
      case CMD.SEND_SELF_ADVERT:
        this.ok()
        this.broadcastAdvert()
        return
      case CMD.RESET_PATH: {
        const key = toHex(r.bytesN(PUB_KEY_SIZE))
        const c = this.contacts.find((x) => x.publicKey === key)
        if (!c) return this.err(ERR_CODE.NOT_FOUND)
        c.outPathLen = OUT_PATH_UNKNOWN
        this.ok()
        return
      }
      case CMD.ADD_UPDATE_CONTACT: {
        const c = decodeFakeContact(frame)
        const existing = this.contacts.find((x) => x.publicKey === c.publicKey)
        if (existing) Object.assign(existing, c)
        else if (this.contacts.length >= this.maxContacts) return this.err(ERR_CODE.TABLE_FULL)
        else this.contacts.push(c)
        this.ok()
        return
      }
      case CMD.SIGN_START: {
        if (this.noSign || !this.seed) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        this.signBuffer = new Uint8Array(0)
        this.write(concat(new Uint8Array([RESP.SIGN_START, 0]), u32le(MAX_SIGN_DATA)))
        return
      }
      case CMD.SIGN_DATA: {
        if (this.noSign || !this.seed) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        if (!this.signBuffer) return this.err(ERR_CODE.BAD_STATE)
        const chunk = frame.subarray(1)
        if (this.signBuffer.length + chunk.length > MAX_SIGN_DATA) {
          return this.err(ERR_CODE.TABLE_FULL)
        }
        this.signBuffer = concat(this.signBuffer, chunk)
        this.ok()
        return
      }
      case CMD.SIGN_FINISH: {
        if (this.noSign || !this.seed) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        if (!this.signBuffer) return this.err(ERR_CODE.BAD_STATE)
        const signature = ed25519.sign(this.signBuffer, this.seed)
        this.signBuffer = null
        this.write(concat(new Uint8Array([RESP.SIGNATURE]), signature))
        return
      }
      case CMD.REMOVE_CONTACT: {
        const key = toHex(r.bytesN(PUB_KEY_SIZE))
        const i = this.contacts.findIndex((x) => x.publicKey === key)
        if (i === -1) return this.err(ERR_CODE.NOT_FOUND)
        this.contacts.splice(i, 1)
        this.ok()
        return
      }
      case CMD.SYNC_NEXT_MESSAGE: {
        const next = this.offlineQueue.shift()
        this.write(next ?? new Uint8Array([RESP.NO_MORE_MESSAGES]))
        return
      }
      case CMD.GET_BATT_AND_STORAGE:
        this.write(
          concat(
            new Uint8Array([RESP.BATT_AND_STORAGE]),
            u16le(this.batteryMv),
            u32le(12),
            u32le(256)
          )
        )
        return
      case CMD.GET_CHANNEL: {
        const index = r.u8()
        const c = this.channels[index]
        if (!c) return this.err(ERR_CODE.NOT_FOUND)
        this.write(
          concat(
            new Uint8Array([RESP.CHANNEL_INFO, index]),
            fixed(c.name, NAME_FIELD_SIZE),
            fromHex(c.secret)
          )
        )
        return
      }
      case CMD.SET_CHANNEL: {
        if (len >= 2 + 32 + 32) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        if (len < 2 + 32 + 16) return this.err(ERR_CODE.UNSUPPORTED_CMD)
        const index = r.u8()
        if (index >= this.maxChannels) return this.err(ERR_CODE.NOT_FOUND)
        const name = fromUtf8z(r.bytesN(NAME_FIELD_SIZE))
        const secret = toHex(r.bytesN(CHANNEL_SECRET_SIZE))
        this.channels[index] = { name, secret }
        this.ok()
        return
      }
      default:
        this.err(ERR_CODE.UNSUPPORTED_CMD)
    }
  }

  private selfInfo(): Uint8Array {
    return concat(
      new Uint8Array([RESP.SELF_INFO, ADV_TYPE.CHAT, this.power, 22]),
      fromHex(this.publicKey),
      i32(this.lat),
      i32(this.lon),
      new Uint8Array([
        this.multiAcks,
        this.location,
        this.telemetry,
        (this.flags & 254) | (this.autoAdd ? 0 : 1),
      ]),
      u32le(this.rf[0]!),
      u32le(this.rf[1]!),
      new Uint8Array(this.rf.slice(2)),
      utf8(this.name)
    )
  }

  contactFrame(code: number, c: FakeContact): Uint8Array {
    return concat(
      new Uint8Array([code]),
      fromHex(c.publicKey),
      new Uint8Array([c.type, c.flags, c.outPathLen]),
      fromHex((c.path ?? '').padEnd(MAX_PATH_SIZE * 2, '0')),
      fixed(c.name, NAME_FIELD_SIZE),
      u32le(c.lastAdvert),
      i32(c.lat),
      i32(c.lon),
      u32le(c.lastMod)
    )
  }

  // ─── Эфир ─────────────────────────────────────────────────────────────────

  /** MyMesh::addToOfflineQueue: при переполнении вытесняется старейшее из канала. */
  protected enqueue(frame: Uint8Array): void {
    if (this.offlineQueue.length >= OFFLINE_QUEUE_SIZE) {
      const i = this.offlineQueue.findIndex(
        (f) => f[0] === RESP.CHANNEL_MSG_RECV || f[0] === RESP.CHANNEL_MSG_RECV_V3
      )
      if (i === -1) return // одни ЛС — новое теряется
      this.offlineQueue.splice(i, 1)
    }
    this.offlineQueue.push(frame)
    if (this.connected) this.write(new Uint8Array([PUSH.MSG_WAITING]))
  }

  private async transmitDirect(
    recipient: FakeContact,
    ts: number,
    attempt: number,
    text: string,
    flood: boolean
  ): Promise<void> {
    const air = this.air
    if (!air) return
    if (air.dropMessages > 0) {
      air.dropMessages--
      return
    }
    const target = air.byPrefix(recipient.publicKey.slice(0, 12), this)
    if (!target) return
    const delivered = target.receiveDirect(this, ts, text, flood)
    if (!delivered) return
    if (air.dropAcks > 0) {
      air.dropAcks--
      return
    }
    const ack = await expectedAck(ts, attempt, text, this.publicKey)
    const send = (): void => this.receiveAck(ack)
    if (air.ackDelayMs > 0) setTimeout(send, air.ackDelayMs)
    else send()
    if (flood) {
      // Ответ по flood приносит обратный путь: дальше — напрямую.
      recipient.outPathLen = 1
      if (this.connected)
        this.write(concat(new Uint8Array([PUSH.PATH_UPDATED]), fromHex(recipient.publicKey)))
    }
  }

  /** BaseChatMesh::onPeerDataRecv: расшифровать можно только от контакта. */
  receiveDirect(from: FakeCompanion, ts: number, text: string, flood: boolean): boolean {
    const sender = this.contacts.find((c) => c.publicKey === from.publicKey)
    if (!sender) return false
    sender.lastMod = this.time
    const head =
      this.appVersion >= 3
        ? new Uint8Array([RESP.CONTACT_MSG_RECV_V3, 40, 0, 0])
        : new Uint8Array([RESP.CONTACT_MSG_RECV])
    this.enqueue(
      concat(
        head,
        fromHex(from.publicKey.slice(0, 12)),
        new Uint8Array([flood ? 2 : 0xff, TXT_TYPE.PLAIN]),
        u32le(ts),
        utf8(text)
      )
    )
    return true
  }

  /** Ответ комнаты на вход (PUSH_CODE_LOGIN_SUCCESS / LOGIN_FAIL). */
  receiveLoginResult(room: FakeCompanion, ok: boolean, isAdmin = false): void {
    if (!this.connected) return
    this.write(
      ok
        ? concat(
            new Uint8Array([PUSH.LOGIN_SUCCESS, isAdmin ? 1 : 0]),
            fromHex(room.publicKey.slice(0, 12)),
            u32le(room.time),
            new Uint8Array([isAdmin ? 3 : 1, room instanceof FakeRepeater ? room.level : 1])
          )
        : concat(new Uint8Array([PUSH.LOGIN_FAIL, 0]), fromHex(room.publicKey.slice(0, 12)))
    )
  }

  /** Пост комнаты: подписанное сообщение с 4 байтами ключа автора (onSignedMessageRecv). */
  receiveSigned(room: FakeCompanion, ts: number, authorKey: string, text: string): void {
    const head =
      this.appVersion >= 3
        ? new Uint8Array([RESP.CONTACT_MSG_RECV_V3, 32, 0, 0])
        : new Uint8Array([RESP.CONTACT_MSG_RECV])
    this.enqueue(
      concat(
        head,
        fromHex(room.publicKey.slice(0, 12)),
        new Uint8Array([0xff, TXT_TYPE.SIGNED_PLAIN]),
        u32le(ts),
        fromHex(authorKey.slice(0, 8)),
        utf8(text)
      )
    )
  }

  private receiveAck(ack: string): void {
    const sentAt = this.expected.get(ack)
    if (sentAt === undefined) return
    this.expected.delete(ack)
    if (this.connected) {
      this.write(
        concat(new Uint8Array([PUSH.SEND_CONFIRMED]), fromHex(ack), u32le(Date.now() - sentAt))
      )
    }
  }

  private broadcastChannel(secret: string, ts: number, text: string): void {
    for (const r of this.air?.radios ?? []) {
      if (r === this) continue
      const index = r.channels.findIndex((c) => c.secret === secret)
      if (index === -1) continue
      const head =
        r.appVersion >= 3
          ? new Uint8Array([RESP.CHANNEL_MSG_RECV_V3, 28, 0, 0])
          : new Uint8Array([RESP.CHANNEL_MSG_RECV])
      r.enqueue(concat(head, new Uint8Array([index, 1, TXT_TYPE.PLAIN]), u32le(ts), utf8(text)))
    }
  }

  /** BaseChatMesh::onAdvertRecv: новый узел — в контакты или «обнаружен». */
  broadcastAdvert(): void {
    for (const r of this.air?.radios ?? []) {
      if (r !== this) r.receiveAdvert(this)
    }
  }

  receiveAdvert(from: FakeCompanion): void {
    const existing = this.contacts.find((c) => c.publicKey === from.publicKey)
    const contact: FakeContact = existing ?? {
      publicKey: from.publicKey,
      type: ADV_TYPE.CHAT,
      flags: 0,
      outPathLen: OUT_PATH_UNKNOWN,
      name: from.name,
      lastAdvert: from.time,
      lat: 0,
      lon: 0,
      lastMod: this.time,
    }
    contact.lat = from.location ? from.lat : 0
    contact.lon = from.location ? from.lon : 0
    contact.name = from.name
    contact.lastAdvert = from.time
    contact.lastMod = this.time
    if (existing || (this.autoAdd && this.contacts.length < this.maxContacts)) {
      if (!existing) this.contacts.push(contact)
      // is_new в прошивке остаётся false и для только что добавленного.
      if (this.connected) this.write(concat(new Uint8Array([PUSH.ADVERT]), fromHex(from.publicKey)))
    } else if (this.connected) {
      this.write(this.contactFrame(PUSH.NEW_ADVERT, contact))
    }
  }

  /** Знакомство двух радио: каждое заносит другое в контакты. */
  static introduce(a: FakeCompanion, b: FakeCompanion): void {
    const entry = (r: FakeCompanion, other: FakeCompanion): FakeContact => ({
      publicKey: other.publicKey,
      type: ADV_TYPE.CHAT,
      flags: 0,
      outPathLen: OUT_PATH_UNKNOWN,
      name: other.name,
      lastAdvert: other.time,
      lat: 0,
      lon: 0,
      lastMod: r.time,
    })
    if (!a.contacts.some((c) => c.publicKey === b.publicKey)) a.contacts.push(entry(a, b))
    if (!b.contacts.some((c) => c.publicKey === a.publicKey)) b.contacts.push(entry(b, a))
  }
}

function decodeFakeContact(frame: Uint8Array): FakeContact {
  const r = new ByteReader(frame)
  r.u8()
  const publicKey = toHex(r.bytesN(PUB_KEY_SIZE))
  const type = r.u8()
  const flags = r.u8()
  const outPathLen = r.u8()
  r.skip(MAX_PATH_SIZE)
  const name = fromUtf8z(r.bytesN(NAME_FIELD_SIZE))
  const lastAdvert = r.u32()
  const lat = r.remaining >= 4 ? r.i32() : 0
  const lon = r.remaining >= 4 ? r.i32() : 0
  const lastMod = r.remaining >= 4 ? r.u32() : 0
  return { publicKey, type, flags, outPathLen, name, lastAdvert, lat, lon, lastMod }
}

export interface FakeRoomOptions extends FakeCompanionOptions {
  /** Пароль гостя; пустой — пускать всех. */
  password?: string
  /** Пароль администратора. */
  adminPassword?: string
}

/**
 * Комната MeshCore (room server, examples/simple_room_server): пускает по
 * паролю, хранит посты и рассылает их вошедшим подписанными сообщениями —
 * сразу и тем, кто войдёт позже (посты новее их последней синхронизации).
 */
export class FakeRoomServer extends FakeCompanion {
  readonly password: string
  readonly adminPassword: string
  /** Кто вошёл: ключ → время последнего поста, который он уже получил. */
  readonly members = new Map<string, number>()
  readonly posts: Array<{ author: string; ts: number; text: string }> = []

  constructor(air: FakeAir, options: FakeRoomOptions) {
    super(air, options)
    this.password = options.password ?? ''
    this.adminPassword = options.adminPassword ?? 'admin'
  }

  /** Узел знает комнату, а комната — его (как после объявлений). */
  meet(member: FakeCompanion): void {
    if (!member.contacts.some((c) => c.publicKey === this.publicKey)) {
      member.contacts.push({
        publicKey: this.publicKey,
        type: ADV_TYPE.ROOM,
        flags: 0,
        outPathLen: OUT_PATH_UNKNOWN,
        name: this.name,
        lastAdvert: this.time,
        lat: 0,
        lon: 0,
        lastMod: member.time,
      })
    }
    if (!this.contacts.some((c) => c.publicKey === member.publicKey)) {
      this.contacts.push({
        publicKey: member.publicKey,
        type: ADV_TYPE.CHAT,
        flags: 0,
        outPathLen: OUT_PATH_UNKNOWN,
        name: member.name,
        lastAdvert: member.time,
        lat: 0,
        lon: 0,
        lastMod: this.time,
      })
    }
  }

  handleLogin(from: FakeCompanion, password: string): void {
    const known = this.members.has(from.publicKey)
    const isAdmin = password === this.adminPassword
    // Пустой пароль пускает тех, кто уже входил (ACL), и в открытую комнату.
    const ok =
      isAdmin || (password === '' ? known || this.password === '' : password === this.password)
    // Как прошивка: на неверный пароль комната молчит, клиент ждёт до таймаута.
    if (!ok) return
    from.receiveLoginResult(this, true, isAdmin)
    const since = this.members.get(from.publicKey) ?? 0
    this.members.set(from.publicKey, since)
    for (const p of this.posts) {
      if (p.ts > since && p.author !== from.publicKey)
        from.receiveSigned(this, p.ts, p.author, p.text)
    }
    this.members.set(from.publicKey, this.posts[this.posts.length - 1]?.ts ?? since)
  }

  /** Пост от вошедшего: сохранить и разослать остальным вошедшим. */
  override receiveDirect(from: FakeCompanion, ts: number, text: string, flood: boolean): boolean {
    if (!this.members.has(from.publicKey)) return super.receiveDirect(from, ts, text, flood)
    this.posts.push({ author: from.publicKey, ts, text })
    for (const key of this.members.keys()) {
      if (key === from.publicKey) continue
      const member = this.air?.byPrefix(key.slice(0, 12), this)
      if (member) {
        member.receiveSigned(this, ts, from.publicKey, text)
        this.members.set(key, ts)
      }
    }
    return true
  }
}

export class FakeRepeater extends FakeCompanion {
  members = new Map<string, boolean>()
  queue = 0
  level = 2
  meet(peer: FakeCompanion) {
    FakeCompanion.introduce(this, peer)
    peer.contacts.find((c) => c.publicKey === this.publicKey)!.type = ADV_TYPE.REPEATER
  }
  handleLogin(from: FakeCompanion, password: string) {
    const admin = password === 'admin'
    const ok = password === '' || admin
    if (ok) this.members.set(from.publicKey, admin)
    from.receiveLoginResult(this, ok, admin)
  }
}
