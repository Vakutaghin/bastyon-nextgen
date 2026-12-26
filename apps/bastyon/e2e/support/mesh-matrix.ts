// Local Matrix HTTP fixture. The SDK, sync listeners, signed binding checks,
// dialog snapshot and outbox all run in the real client.
import { expect, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { ECPairFactory } from 'ecpair'
import * as ecc from 'tiny-secp256k1'
import {
  deriveMessengerKeys,
  generateKeyPairFromMnemonic,
} from '../../src/blockchain/core/keys/key-generator'
import { Buffer } from '../../src/blockchain/utils/buffer-polyfill'
import { generatePocketnetAddress } from '../../src/blockchain/core/addresses/address-generator'
import { signRevocation, type MeshBinding } from '../../src/mesh/binding'
import { useMockNode } from './mock-node'
import { signIn, MNEMONIC } from './mock-mesh'

const host = 'matrix.pocketnet.app'
export const room = '!offline:' + host
const privateKey = Uint8Array.from({ length: 32 }, (_, i) => i + 45)
const publicKey = ECPairFactory(ecc).fromPrivateKey(privateKey).publicKey
const address = generatePocketnetAddress(Buffer.from(publicKey)).address
export const contact = { privateKey, publicKey, address }
const peer = '@' + Buffer.from(address).toString('hex') + ':' + host
const profile = {
  id: 2,
  address,
  name: 'MeshPilot',
  k: deriveMessengerKeys(Buffer.from(privateKey))
    .map((k) => k.public)
    .join(','),
}

function initialSync(
  me: string,
  binding: MeshBinding,
  time: number,
  withdrawn: boolean,
  updates: MeshBinding[]
) {
  const members = [me, peer].map((id, i) => ({
    type: 'm.room.member',
    state_key: id,
    event_id: '$member' + i,
    sender: id,
    origin_server_ts: time - 100,
    content: { membership: 'join', displayname: i ? profile.name : 'Operator' },
  }))
  const product = parseInt(me.slice(1), 16) * parseInt(peer.slice(1), 16) * 2
  const name = '#' + createHash('sha224').update(String(product)).digest('hex')
  const topic = {
    type: 'm.room.name',
    state_key: '',
    event_id: '$name',
    sender: me,
    origin_server_ts: time - 50,
    content: { name },
  }
  const message = {
    type: 'm.room.message',
    event_id: '$binding',
    origin_server_ts: time,
    sender: peer,
    content: { msgtype: 'm.text', body: 'Network address', bastyonMesh: [binding] },
  }
  const recipient = Buffer.from(me.slice(1).split(':')[0]!, 'hex').toString()
  const events = withdrawn
    ? [
        message,
        {
          ...message,
          event_id: '$withdraw',
          origin_server_ts: time + 1,
          content: {
            msgtype: 'm.text',
            body: 'Withdrawn',
            bastyonMeshRevoke: signRevocation(contact, recipient, binding.net, binding.ts + 1),
          },
        },
        { ...message, event_id: '$replay', origin_server_ts: time + 2 },
      ]
    : [
        message,
        ...updates.map((update, index) => ({
          ...message,
          event_id: '$update' + index,
          origin_server_ts: time + 10 + index,
          content: { ...message.content, bastyonMesh: [update] },
        })),
      ]
  return {
    next_batch: 'first',
    rooms: {
      join: {
        [room]: {
          state: { events: [...members, topic] },
          timeline: { events, limited: true, prev_batch: 'history' },
          ephemeral: { events: [] },
          account_data: { events: [] },
          unread_notifications: { notification_count: 0, highlight_count: 0 },
        },
      },
    },
  }
}

export class MeshMatrix {
  online = true
  readonly sent: string[] = []
  // Subsequent signed bindings in arrival order, including stale replays.
  readonly updates: MeshBinding[] = []
  readonly time = Date.now() - 60000
  logins = 0
  syncs = 0
  constructor(
    readonly binding: MeshBinding,
    readonly withdrawn = false,
    readonly device = 'LOCAL'
  ) {}

  private next?: (body: Record<string, unknown>, own?: boolean) => Promise<void>
  async deliver(body: Record<string, unknown>) {
    await expect.poll(() => !!this.next).toBe(true)
    await this.next!(body)
  }

  async replayOwn(encrypted: string) {
    await expect.poll(() => !!this.next).toBe(true)
    await this.next!(JSON.parse(encrypted), true)
  }

  async attach(page: Page) {
    this.next = undefined
    let me = ''
    let synced = false
    await page.route('**/_matrix/**', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const path = url.pathname
      if (path.endsWith('/login')) this.logins++
      if (path.includes('/send/')) this.sent.push(request.postData() ?? '')
      if (!this.online) return route.abort()
      if (path.endsWith('/login')) {
        me = '@' + request.postDataJSON().user + ':' + host
        return route.fulfill({
          json: { user_id: me, access_token: 'fixture', device_id: this.device },
        })
      }
      if (path.endsWith('/sync')) {
        const encrypt = (texts: string[]) =>
          page.evaluate(
            async ({ keys, peer, users, texts }) => {
              const path = '/e2e/support/mesh-peer-crypto.ts'
              const { PcryptoService } = await import(path)
              const sender = new PcryptoService(keys, peer)
              return Promise.all(
                texts.map(async (text) => {
                  const { block, keys: body } = await sender.encryptKey(text, users, 10, 2)
                  return { msgtype: 'm.encrypted', body, block, version: 2 }
                })
              )
            },
            {
              keys: deriveMessengerKeys(Buffer.from(privateKey)),
              peer,
              users: [
                {
                  id: me,
                  keys: deriveMessengerKeys(generateKeyPairFromMnemonic(MNEMONIC).privateKey).map(
                    (k) => k.public
                  ),
                },
                { id: peer, keys: profile.k.split(','), dbId: profile.id },
              ],
              texts,
            }
          )
        if (synced) {
          this.next = async (body, own) => {
            this.next = undefined
            const [content] = own ? [body] : await encrypt([JSON.stringify(body)])
            const id = ++this.syncs
            await route.fulfill({
              json: {
                next_batch: 'batch-' + id,
                rooms: {
                  join: {
                    [room]: {
                      timeline: {
                        limited: false,
                        events: [
                          {
                            type: 'm.room.message',
                            event_id: '$next' + id,
                            sender: own ? me : peer,
                            origin_server_ts: Date.now(),
                            content,
                          },
                        ],
                      },
                    },
                  },
                },
              },
            })
          }
          return
        }
        synced = true
        const result = initialSync(me, this.binding, this.time, this.withdrawn, this.updates)
        const events = result.rooms.join[room]!.timeline.events
        // Exercise the same direct encryption format as a real peer. No
        // plaintext fallback or pre-populated decryption cache in this fixture.
        const encrypted = await encrypt(events.map((event) => JSON.stringify(event.content)))
        Object.assign(result.rooms.join[room]!.timeline, {
          events: events.map((event, i) => ({ ...event, content: encrypted[i] })),
        })
        result.next_batch = 'batch-' + ++this.syncs
        return route.fulfill({ json: result })
      }
      if (path.includes('/send/')) {
        return route.fulfill({ json: { event_id: '$sent' + this.sent.length } })
      }
      if (path.endsWith('/versions')) return route.fulfill({ json: { versions: ['v1.6'] } })
      if (path.endsWith('/filter')) return route.fulfill({ json: { filter_id: 'test' } })
      if (path.endsWith('/pushrules/')) return route.fulfill({ json: { global: {} } })
      if (path.endsWith('/messages'))
        return route.fulfill({ json: { chunk: [], start: 'history' } })
      return route.fulfill({ json: {} })
    })
  }

  async firstStart(page: Page, beforeChat?: () => Promise<void>) {
    await useMockNode(page, { profiles: [profile], comments: [], posts: [] })
    await this.attach(page)
    await page.goto('/')
    await page.waitForSelector('#app > *', { timeout: 60_000 })
    await page.addLocatorHandler(
      page.getByRole('button', { name: 'Понятно', exact: true }),
      (button) => button.click()
    )
    await signIn(page)
    await expect
      .poll(
        () =>
          page.evaluate(
            (id) =>
              Object.keys(localStorage).some(
                (key) => key.startsWith('BST_MSG_DIALOGS_') && localStorage[key].includes(id)
              ),
            room
          ),
        { timeout: 20000 }
      )
      .toBe(true)
    await beforeChat?.()
    await openRoom(page)
    await expect
      .poll(
        () =>
          page.evaluate(
            (dest) =>
              Object.keys(localStorage).some(
                (key) => key.startsWith('BST_MESH_ROUTES_') && localStorage[key].includes(dest)
              ),
            this.withdrawn ? 'received' : this.binding.dest
          ),
        { timeout: 15000 }
      )
      .toBe(true)
  }
}

export async function openRoom(page: Page) {
  await page.evaluate(async (id) => {
    const path = '/src/features/messenger/store/messenger-store.ts'
    const store = (await import(path)).useMessengerStore()
    await store.openMessenger()
    void store.openChat(id)
  }, room)
}
