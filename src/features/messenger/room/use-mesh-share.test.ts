// Свои адреса в mesh-сетях в обычный чат: ни одной сети — на страницу mesh,
// иначе — подписанные записи связки через стор; отказ — тостом.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  rns: { available: true, status: 'idle' as string, address: null as string | null },
  push: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/mesh/store/mesh-connection-store', () => ({
  useMeshConnectionStore: () => ({ status: 'idle' }),
}))
vi.mock('@/mesh/store/meshtastic-connection-store', () => ({
  useMeshtasticConnectionStore: () => ({ status: 'connected' }),
}))
vi.mock('@/mesh/store/reticulum-store', () => ({ useReticulumStore: () => h.rns }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: h.push }) }))
vi.mock('@/services/toast/app-toast', () => ({ appToast: { info: h.info, error: h.error } }))
vi.mock('@/i18n', () => ({ t: (key: string) => key }))

import { useMeshShare } from './use-mesh-share'

beforeEach(() => {
  vi.clearAllMocks()
  h.rns.status = 'idle'
  h.rns.address = null
})

describe('useMeshShare', () => {
  it('asks to start a network when none is up', async () => {
    const share = vi.fn(async () => 'no_node' as const)
    await useMeshShare(share).shareAddress()
    expect(h.info).toHaveBeenCalledWith({ message: 'mesh.share.startNode' })
    expect(h.push).toHaveBeenCalledWith({ path: '/mesh', query: { net: 'reticulum' } })
  })

  it('shares the signed binding when the node runs', async () => {
    h.rns.status = 'running'
    h.rns.address = 'ab'.repeat(16)
    const share = vi.fn(async () => 'sent' as const)
    const mesh = useMeshShare(share)
    expect(mesh.available.value).toBe(true)
    await mesh.shareAddress()
    expect(share).toHaveBeenCalledOnce()
    expect(h.info).not.toHaveBeenCalled()
    expect(h.error).not.toHaveBeenCalled()
  })

  it('allows sharing with just a Meshtastic radio', async () => {
    h.rns.available = false
    const share = vi.fn(async () => 'sent' as const)
    const mesh = useMeshShare(share)
    expect(mesh.available.value).toBe(true)
    await mesh.shareAddress()
    expect(share).toHaveBeenCalledOnce()
    h.rns.available = true
  })
  it('says so when the binding could not be sent', async () => {
    h.rns.status = 'running'
    h.rns.address = 'ab'.repeat(16)
    await useMeshShare(async () => 'failed').shareAddress()
    expect(h.error).toHaveBeenCalledWith({ message: 'mesh.share.failed' })
  })
})
