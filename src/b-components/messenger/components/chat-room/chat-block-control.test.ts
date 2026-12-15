import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { Buffer } from 'buffer'
import { toBase58Check } from '@/blockchain/core/addresses/address-hash-utils'
import { i18n, setI18nLocale } from '@/i18n'
import {
  addressToHex,
  hexToAddress,
} from '@/features/messenger/services/matrix-service/address-codec'
import ChatBlockControl from './chat-block-control.vue'

const h = vi.hoisted(() => ({
  peer: '',
  ignored: [] as string[],
  setIgnored: vi.fn(),
  block: vi.fn(),
  unblock: vi.fn(),
  remove: vi.fn(),
  error: vi.fn(),
}))
const address = toBase58Check(Buffer.alloc(20, 3), 0x37)
const roomId = '!direct:matrix.example'
const blocked = reactive(new Set<string>())
vi.mock('@/blockchain/store/auth-store', () => ({ useAuthStore: () => ({ getUserAddress: 'me' }) }))
vi.mock('@/stores/user-relations-store', () => ({
  useUserRelationsStore: () => ({
    isBlocked: (address: string) => blocked.has(address),
    isPending: () => false,
    init: vi.fn(),
    block: h.block,
    unblock: h.unblock,
  }),
}))
vi.mock('@/services/toast/app-toast', () => ({ appToast: { error: h.error } }))
vi.mock('@/features/messenger/services/matrix-service', () => {
  const client = {
    getUserId: () => '@me:matrix.example',
    getIgnoredUsers: () => h.ignored,
    setIgnoredUsers: h.setIgnored,
    getRoom: () => ({ getJoinedMembers: () => [{ userId: h.peer }] }),
  }
  return {
    matrixService: {
      getClient: () => client,
      getBaseUrl: () => 'https://matrix.example',
      hexToAddress: (hex: string) => hexToAddress(hex),
    },
  }
})

let w: VueWrapper<InstanceType<typeof ChatBlockControl>>
const button = (label: string) =>
  w
    .get('[role="dialog"]')
    .findAll('button')
    .find((b) => b.text() === label)!
const confirm = async (label = 'Заблокировать') => {
  await button(label).trigger('click')
  await flushPromises()
}
async function open() {
  w.vm.show()
  await flushPromises()
}
beforeAll(async () => {
  await setI18nLocale('ru')
})
beforeEach(() => {
  vi.resetAllMocks()
  blocked.clear()
  h.peer = '@' + addressToHex(address) + ':matrix.example'
  h.ignored = ['@other:matrix.example']
  h.setIgnored.mockImplementation(async (list: string[]) => {
    h.ignored = list
  })
  h.block.mockImplementation(async (a: string) => {
    blocked.add(a)
  })
  h.unblock.mockImplementation(async (a: string) => {
    blocked.delete(a)
  })
  w = mount(ChatBlockControl, {
    props: { roomId, removeDialog: h.remove },
    global: {
      plugins: [i18n],
      stubs: { UiPortal: { template: '<div><slot /></div>' } },
      provide: { theme: {} },
    },
  })
})
afterEach(() => w.unmount())

describe('block options in a direct chat', () => {
  it('defaults to chats only and retains history. Unmuting does not touch the account', async () => {
    await open()
    expect(w.get<HTMLInputElement>('input[value="chat"]').element.checked).toBe(true)
    expect(w.get<HTMLInputElement>('input[type="checkbox"]').element.checked).toBe(false)
    await confirm()
    expect(h.ignored).toContain(h.peer)
    await open()
    expect(w.find('input[type="checkbox"]').exists()).toBe(false)
    await confirm('Разблокировать')
    expect(h.ignored).toEqual(['@other:matrix.example'])
    expect(h.block).not.toHaveBeenCalled()
    expect(h.unblock).not.toHaveBeenCalled()
    expect(h.remove).not.toHaveBeenCalled()
  })
  it('keeps options local to each confirmation and removes only the selected room', async () => {
    await open()
    await w.get('input[type="checkbox"]').setValue(true)
    await confirm('Отмена')
    expect(h.setIgnored).not.toHaveBeenCalled()
    await open()
    expect(w.get<HTMLInputElement>('input[type="checkbox"]').element.checked).toBe(false)
    await w.get('input[type="checkbox"]').setValue(true)
    await confirm()
    expect(h.block).not.toHaveBeenCalled()
    expect(h.remove).toHaveBeenCalledExactlyOnceWith(roomId)
  })
  it('retries the account block without unmuting or deleting the conversation on failure', async () => {
    h.block.mockRejectedValueOnce(new Error('offline'))
    await open()
    await w.get('input[value="account"]').setValue(true)
    await w.get('input[type="checkbox"]').setValue(true)
    await confirm()
    expect(h.error).toHaveBeenCalled()
    expect(h.ignored).toContain(h.peer)
    expect(h.remove).not.toHaveBeenCalled()
    await confirm()
    expect(h.setIgnored).toHaveBeenCalledTimes(1)
    expect(h.block).toHaveBeenCalledWith(address)
    expect(h.remove).toHaveBeenCalledExactlyOnceWith(roomId)
  })
  it('unblocks a blocked account without deleting history', async () => {
    blocked.add(address)
    h.ignored.push(h.peer)
    await open()
    expect(w.get<HTMLInputElement>('input[value="account"]').element.checked).toBe(true)
    await confirm('Разблокировать')
    expect(h.unblock).toHaveBeenCalledWith(address)
    expect(h.ignored).not.toContain(h.peer)
    expect(h.remove).not.toHaveBeenCalled()
  })
  it('keeps the room and skips the account transaction when Matrix refuses', async () => {
    h.setIgnored.mockRejectedValueOnce(new Error('offline'))
    await open()
    await w.get('input[value="account"]').setValue(true)
    await w.get('input[type="checkbox"]').setValue(true)
    await confirm()
    expect(h.block).not.toHaveBeenCalled()
    expect(h.remove).not.toHaveBeenCalled()
  })
  it('only offers messenger blocking for a federated Matrix ID', async () => {
    h.peer = h.peer.replace('matrix.example', 'other.example')
    await open()
    expect(w.find('input[value="account"]').exists()).toBe(false)
  })
})
