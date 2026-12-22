// Оркестрация модуля IPFS на фронте: отмена установки и то, как стор
// переживает отменённую/упавшую установку.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const { invoke, tor } = vi.hoisted(() => ({
  invoke: vi.fn(),
  tor: { wantsTor: false },
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }))
vi.mock('@/stores/tor-store', async () => {
  const { reactive } = await import('vue')
  const state = reactive(tor)
  return { useTorStore: () => state }
})

import { useTorStore } from '@/stores/tor-store'
import { changeTorRoute } from '@/helpers/tor/route-lifetime'
import { useIpfsStore, type IpfsStateSnapshot } from './ipfs-store'
import { IPFS_GATEWAY } from '@/helpers/ipfs/ipfs-viewer'

function snapshot(over: Partial<IpfsStateSnapshot> = {}): IpfsStateSnapshot {
  return {
    status: 'off',
    message: null,
    gateway_port: 0,
    installed: false,
    ...over,
  }
}

function memStorage() {
  const store = new Map<string, string>()
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size
    },
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memStorage())
  // Стор решает «десктоп или нет» по глобалам Tauri при создании состояния.
  ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
  setActivePinia(createPinia())
  invoke.mockReset()
  tor.wantsTor = false
})

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
  vi.unstubAllGlobals()
})

describe('ipfs-store: отмена установки', () => {
  it('останавливает Kubo, если запуск завершился после выбора Tor', async () => {
    const store = useIpfsStore()
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'ipfs_stop') return snapshot()
      Object.assign(useTorStore(), { wantsTor: true })
      changeTorRoute()
      return snapshot({ status: 'running', gateway_port: 8080 })
    })
    expect(await store.ensureRunning()).toBeNull()
    expect(invoke.mock.calls.map(([cmd]) => cmd)).toEqual(['ipfs_ensure', 'ipfs_stop'])
    expect(store.status).toBe('off')
  })

  it('не возвращает порт из опоздавшего запуска Kubo', async () => {
    const store = useIpfsStore()
    invoke.mockImplementation(async () => {
      changeTorRoute()
      return snapshot({ status: 'running', gateway_port: 8080 })
    })
    expect(await store.ensureRunning()).toBeNull()
    expect(store.status).not.toBe('running')
  })

  it('ссылка открывается через публичный шлюз, скачивание прерывается, согласие сброшено', async () => {
    const store = useIpfsStore()
    store.setConsent('accepted')
    // Установка «идёт»: ensure не отвечает, пока её не отменят.
    let finishEnsure: (s: IpfsStateSnapshot) => void = () => {}
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'ipfs_ensure')
        return new Promise<IpfsStateSnapshot>((resolve) => (finishEnsure = resolve))
      if (cmd === 'ipfs_cancel_install') {
        finishEnsure(snapshot({ status: 'off' }))
        return undefined
      }
      return undefined
    })

    const gateway = store.resolveGateway()
    await vi.dynamicImportSettled()
    expect(store.modalPhase).toBe('progress')
    await store.abortInstall()

    await expect(gateway).resolves.toBe(IPFS_GATEWAY)
    expect(invoke).toHaveBeenCalledWith('ipfs_cancel_install', undefined)
    expect(store.consent).toBe('unknown')
    expect(localStorage.getItem('ipfs:consent')).toBe('unknown')
    expect(store.modalOpen).toBe(false)
  })

  it('отменённая установка — не сбой: без паузы, следующий клик снова спросит', async () => {
    const store = useIpfsStore()
    invoke.mockResolvedValue(snapshot({ status: 'off' }))

    await expect(store.ensureRunning()).resolves.toBeNull()

    expect(store.status).toBe('off')
    expect(store._recentlyFailed()).toBe(false)
  })

  it('упавшая установка — сбой с паузой перед следующей попыткой', async () => {
    const store = useIpfsStore()
    invoke.mockRejectedValue('network is unreachable')

    await expect(store.ensureRunning()).resolves.toBeNull()

    expect(store.status).toBe('failed')
    expect(store.message).toBe('network is unreachable')
    expect(store._recentlyFailed()).toBe(true)
  })

  it('прогресс скачивания не застывает после отмены', () => {
    const store = useIpfsStore()
    store.install = { phase: 'downloading', fraction: 0.4, message: '40%' }
    store.applySnapshot(snapshot({ status: 'installing' }))
    expect(store.install).not.toBeNull()
    store.applySnapshot(snapshot({ status: 'off' }))
    expect(store.install).toBeNull()
  })
})

describe('ipfs-store: сохранение файла', () => {
  const target = { namespace: 'ipfs' as const, root: 'bafyroot', path: 'docs/my%20file.pdf' }

  it('части ссылки уходят в Rust как есть — URL и диалог собирает он', async () => {
    const store = useIpfsStore()
    invoke.mockResolvedValue(true)

    await expect(store.saveFile('public', target, 'my file.pdf', { sizeHint: 42 })).resolves.toBe(
      'saved'
    )

    expect(invoke).toHaveBeenCalledWith('ipfs_save', {
      source: 'public',
      namespace: 'ipfs',
      root: 'bafyroot',
      path: 'docs/my%20file.pdf',
      suggestedName: 'my file.pdf',
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      sizeHint: 42,
    })
  })

  it('прогресс сохранения приходит по его id, отмена уходит в Rust и не считается ошибкой', async () => {
    const store = useIpfsStore()
    const listeners: Record<string, (e: { payload: unknown }) => void> = {}
    const { listen } = await import('@tauri-apps/api/event')
    vi.mocked(listen).mockImplementation(async (event: string, handler) => {
      listeners[event] = handler as (e: { payload: unknown }) => void
      return () => {}
    })
    const seen: Array<{ received: number; total: number | null }> = []
    let finish: (v: unknown) => void = () => {}
    invoke.mockImplementation((cmd: string, args?: { id?: string }) => {
      if (cmd === 'ipfs_save_encrypted') {
        // Rust сообщает прогресс по id этого сохранения, потом его отменяют.
        setTimeout(() => {
          listeners['ipfs:save-progress']?.({ payload: { id: 'other', received: 1, total: 9 } })
          listeners['ipfs:save-progress']?.({ payload: { id: args?.id, received: 5, total: 9 } })
        })
        return new Promise((_, reject) => (finish = reject))
      }
      if (cmd === 'ipfs_cancel_save') {
        finish('cancelled')
        return Promise.resolve()
      }
      return Promise.resolve(undefined)
    })

    const result = store.saveEncrypted('public', 'bafyenc', 'a2V5', 'x.zip', {
      sizeHint: 9,
      onProgress: (p) => {
        seen.push({ received: p.received, total: p.total })
        p.cancel()
      },
    })

    await expect(result).resolves.toBe('cancelled')
    expect(seen).toEqual([{ received: 5, total: 9 }])
    expect(store.message).toBeNull()
    expect(invoke).toHaveBeenCalledWith('ipfs_cancel_save', { id: expect.any(String) })
  })

  it('отмена диалога и ошибка различаются, код ошибки остаётся в message', async () => {
    const store = useIpfsStore()
    invoke.mockResolvedValueOnce(false)
    await expect(store.saveFile('local', target, 'a')).resolves.toBe('cancelled')

    invoke.mockRejectedValueOnce('verify-mismatch: block 01 does not match its CID')
    await expect(store.saveFile('public', target, 'a')).resolves.toBe('failed')
    expect(store.message).toMatch(/^verify-mismatch/)
  })
})

describe('ipfs-store: «Мои файлы»', () => {
  const ALICE = 'PQ8AiCHJaTZAThr2TnpkQYDEYTqULsMhCT'
  const share = (cid: string, key?: string) => ({
    cid,
    name: `${cid}.pdf`,
    size: 1,
    addedAt: 1,
    key,
  })

  function running(store: ReturnType<typeof useIpfsStore>) {
    store.setConsent('accepted')
    invoke.mockImplementation(async (cmd: string, args?: { private?: boolean; cid?: string }) => {
      if (cmd === 'ipfs_ensure') return snapshot({ status: 'running', gateway_port: 8080 })
      if (cmd === 'ipfs_shares') return [share('bafyold')]
      if (cmd === 'ipfs_pick_files') return [{ token: 'tok', name: 'a.pdf', size: 3 }]
      if (cmd === 'ipfs_publish')
        return args?.private ? share('bafysecret', 'a2V5') : share('bafynew')
      if (cmd === 'ipfs_seed') return { ...share(args?.cid ?? ''), received: true }
      if (cmd === 'ipfs_share_status') return { bafyold: 'pinning' }
      return undefined
    })
  }

  it('старые запросы файлов и статусов не замещают список другого владельца', async () => {
    const store = useIpfsStore()
    let files!: (list: unknown[]) => void
    let status!: (state: unknown) => void
    invoke.mockImplementation(async (cmd: string, args: { account: string }) => {
      if (args.account !== ALICE) return cmd === 'ipfs_shares' ? [share('new')] : { new: 'pinned' }
      if (cmd === 'ipfs_shares')
        return new Promise((resolve) => {
          files = resolve
        })
      return new Promise((resolve) => {
        status = resolve
      })
    })
    const list = store.loadShares(ALICE)
    await vi.waitFor(() => expect(files).toBeTypeOf('function'))
    const pin = store.refreshShareStatus(ALICE)
    await vi.waitFor(() => expect(status).toBeTypeOf('function'))
    await store.loadShares('test-owner')
    await store.refreshShareStatus('test-owner')
    files([share('old', 'private')])
    status({ old: 'failed' })
    await Promise.all([list, pin])
    expect(store.sharesAccount).toBe('test-owner')
    expect(store.shares).toEqual([share('new')])
    expect(store.remoteStatus).toEqual({ new: 'pinned' })
  })

  it('ошибка отключения сервиса сохраняет его состояние и статусы', async () => {
    const store = useIpfsStore()
    store.pinServiceConfigured = true
    store.remoteStatus = { saved: 'pinned' }
    invoke.mockRejectedValueOnce(new Error('offline'))
    expect(await store.clearPinService()).toBe(false)
    expect(store.pinServiceConfigured).toBe(true)
    expect(store.remoteStatus).toEqual({ saved: 'pinned' })
  })

  it('выбор файла — токен, публикация по нему от имени аккаунта, наверх списка', async () => {
    const store = useIpfsStore()
    running(store)
    await store.loadShares(ALICE)

    const [picked] = await store.pickFiles()
    expect(picked).toEqual({ token: 'tok', name: 'a.pdf', size: 3 })
    await expect(store.publish(ALICE, picked!, 'public')).resolves.toMatchObject({ cid: 'bafynew' })
    await store.publish(ALICE, picked!, 'private')

    expect(invoke).toHaveBeenCalledWith('ipfs_publish', {
      account: ALICE,
      token: 'tok',
      private: false,
    })
    expect(invoke).toHaveBeenCalledWith('ipfs_publish', {
      account: ALICE,
      token: 'tok',
      private: true,
    })
    expect(store.shares.map((s) => s.cid)).toEqual(['bafysecret', 'bafynew', 'bafyold'])
  })

  it('чужой список публикация не трогает', async () => {
    const store = useIpfsStore()
    running(store)
    await store.loadShares(ALICE)
    const picked = { token: 'tok', name: 'a.pdf', size: 3 }
    await store.publish('PR7srzZt4EfcNb3s27grgmiG8aB9vYNV82', picked, 'public')
    expect(store.shares.map((s) => s.cid)).toEqual(['bafyold'])
  })

  it('«Раздавать дальше»: чужой файл закрепляется и попадает в список как полученный', async () => {
    const store = useIpfsStore()
    running(store)
    await store.loadShares(ALICE)

    const seeded = await store.seed(ALICE, {
      cid: 'bafyfriend',
      name: 'x.zip',
      size: 9,
      key: 'a2V5',
    })

    expect(invoke).toHaveBeenCalledWith('ipfs_seed', {
      account: ALICE,
      cid: 'bafyfriend',
      name: 'x.zip',
      size: 9,
      key: 'a2V5',
    })
    expect(seeded?.received).toBe(true)
    expect(store.shares[0]?.cid).toBe('bafyfriend')
  })

  it('«Перестать раздавать» убирает файл и его статус на сервисе', async () => {
    const store = useIpfsStore()
    running(store)
    await store.loadShares(ALICE)
    await store.refreshShareStatus(ALICE)
    expect(store.remoteStatus).toEqual({ bafyold: 'pinning' })

    await store.unshare(ALICE, 'bafyold')

    expect(invoke).toHaveBeenCalledWith('ipfs_unshare', { account: ALICE, cid: 'bafyold' })
    expect(store.shares).toEqual([])
    expect(store.remoteStatus).toEqual({})
  })

  it('удалённый аккаунт: его файлы больше не раздаются, список очищен', async () => {
    const store = useIpfsStore()
    running(store)
    await store.loadShares(ALICE)
    await store.forgetAccount(ALICE)
    expect(invoke).toHaveBeenCalledWith('ipfs_forget_account', { account: ALICE })
    expect(store.shares).toEqual([])
  })
})

describe('ipfs-store: нода после перезапуска приложения', () => {
  /** Модуль стоит, нода выключена; ensure её поднимает. */
  function installedNode(): void {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'ipfs_status') return snapshot({ installed: true })
      if (cmd === 'ipfs_ensure')
        return snapshot({ status: 'running', gateway_port: 8080, installed: true })
      return undefined
    })
  }

  function started(): boolean {
    return invoke.mock.calls.some(([cmd]) => cmd === 'ipfs_ensure')
  }

  it('нода, которую не выключали, поднимается сама — без скачивания и один раз', async () => {
    localStorage.setItem('ipfs:consent', 'accepted')
    installedNode()
    const store = useIpfsStore()

    await store.hydrate()
    await vi.waitFor(() => expect(store.status).toBe('running'))
    await store.hydrate()

    expect(invoke.mock.calls.filter(([cmd]) => cmd === 'ipfs_ensure')).toHaveLength(1)
    expect(localStorage.getItem('ipfs:run')).toBe('1')
  })

  it('выключенная вручную остаётся выключенной', async () => {
    localStorage.setItem('ipfs:consent', 'accepted')
    installedNode()
    await useIpfsStore().stop()
    expect(localStorage.getItem('ipfs:run')).toBe('0')

    setActivePinia(createPinia())
    await useIpfsStore().hydrate()
    await vi.dynamicImportSettled()

    expect(started()).toBe(false)
  })

  it('выключил Tor, а не человек, — при следующем запуске нода поднимется', async () => {
    localStorage.setItem('ipfs:consent', 'accepted')
    localStorage.setItem('ipfs:run', '1')
    installedNode()
    await useIpfsStore().stop({ remember: false })

    expect(localStorage.getItem('ipfs:run')).toBe('1')
  })

  it('под Tor, без модуля или без согласия — не поднимается', async () => {
    installedNode()
    localStorage.setItem('ipfs:consent', 'accepted')
    tor.wantsTor = true
    await useIpfsStore().hydrate()

    tor.wantsTor = false
    setActivePinia(createPinia())
    invoke.mockImplementation(async (cmd: string) =>
      cmd === 'ipfs_status' ? snapshot({ installed: false }) : undefined
    )
    await useIpfsStore().hydrate()

    localStorage.setItem('ipfs:consent', 'declined')
    setActivePinia(createPinia())
    installedNode()
    await useIpfsStore().hydrate()
    await vi.dynamicImportSettled()

    expect(started()).toBe(false)
  })
})
