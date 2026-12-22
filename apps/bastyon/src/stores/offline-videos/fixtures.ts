// Стор скачанного: список и события бэкенда, свои и чужие аккаунты на одном
// устройстве, постановка, удаление, «автор удалил», повтор после сети.

import { beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import type {
  OfflineBackend,
  OfflineChanged,
  OfflineItem,
  OfflineMeta,
  OfflineProgress,
} from '@/services/offline-video/types'

const h = vi.hoisted(() => ({
  backend: null as OfflineBackend | null,
  auth: null as { getUserAddress: string | null; isUserAuthenticated: boolean } | null,
  info: vi.fn(),
  captions: vi.fn(async () => [] as unknown[]),
  subscriptions: vi.fn(async (): Promise<unknown[]> => []),
  toast: vi.fn(),
}))

vi.mock('@/services/toast/app-toast', () => ({
  appToast: { info: h.toast, success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))
vi.mock('@/services/offline-video/subscription-videos', () => ({
  fetchSubscriptionVideos: h.subscriptions,
}))
vi.mock('@/services/offline-video/backend', () => ({
  offlineBackend: async () => h.backend,
}))
vi.mock('@/blockchain/store/auth-store', () => ({ useAuthStore: () => h.auth }))
vi.mock('@/stores/tor-store', () => ({ useTorStore: () => ({ shouldTorify: false }) }))
vi.mock('@/helpers/api/peertube-api', async (orig) => ({
  ...(await orig<typeof import('@/helpers/api/peertube-api')>()),
  getPeerTubeVideoInfo: h.info,
  getPeerTubeCaptions: h.captions,
}))

import { resetOfflineLookup } from '@/services/offline-video/offline-lookup'

const UUID = 'aaaaaaaa-0000-4000-8000-000000000001'
const DAY = 24 * 60 * 60 * 1000
const URL1 = `peertube://peertube701.pocketnet.app/${UUID}`

function meta(over: Partial<OfflineMeta> = {}): OfflineMeta {
  return {
    id: `${UUID}-144`,
    peertubeUrl: URL1,
    kind: 'video',
    uuid: UUID,
    title: 'Ролик',
    author: { address: 'PAuthor' },
    height: 144,
    size: 100,
    createdAt: 1,
    accounts: ['PMe'],
    ...over,
  }
}

function item(
  over: Partial<OfflineMeta> = {},
  status: OfflineItem['state']['status'] = 'done'
): OfflineItem {
  const m = meta(over)
  return { id: m.id, meta: m, state: { status, received: status === 'done' ? 100 : 0, total: 100 } }
}

function fake(initial: OfflineItem[] = []) {
  const items = new Map(initial.map((i) => [i.id, i]))
  let changed: (e: OfflineChanged) => void = () => {}
  let progress: (p: OfflineProgress) => void = () => {}
  const backend = {
    kind: 'tauri',
    list: vi.fn(async () => [...items.values()]),
    enqueue: vi.fn(async (job, m) => {
      const it: OfflineItem = {
        id: job.id,
        meta: m,
        state: { status: 'queued', received: 0, total: job.size },
      }
      items.set(job.id, it)
      return it
    }),
    pause: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
    remove: vi.fn(async (id: string) => void items.delete(id)),
    patchMeta: vi.fn(async (id: string, patch: Record<string, unknown>) => {
      const it = items.get(id)!
      const next = { ...it, meta: { ...it.meta, ...patch } as OfflineMeta }
      items.set(id, next)
      return next
    }),
    usage: vi.fn(async () => ({ used: 100, free: 10_000_000_000 })),
    clear: vi.fn(async () => items.clear()),
    fileUrl: vi.fn(
      async (id: string, file: string) => `bastyon-offline://localhost/${id}%2F${file}`
    ),
    onProgress: vi.fn(async (cb: (p: OfflineProgress) => void) => {
      progress = cb
      return () => {}
    }),
    onChanged: vi.fn(async (cb: (e: OfflineChanged) => void) => {
      changed = cb
      return () => {}
    }),
  } satisfies OfflineBackend
  return {
    backend,
    items,
    changed: (e: OfflineChanged) => changed(e),
    progress: (p: OfflineProgress) => progress(p),
  }
}

const SOURCE = {
  peertubeUrl: URL1,
  kind: 'video' as const,
  title: 'Ролик',
  author: { address: 'PAuthor', name: 'Автор' },
}

function videoInfo(state = 1) {
  return {
    id: 1,
    uuid: UUID,
    name: 'Ролик',
    state: { id: state },
    servedBy: 'peertube701.pocketnet.app',
    streamingPlaylists: [
      {
        id: 1,
        playlistUrl: 'https://peertube701.pocketnet.app/hls/master.m3u8',
        files: [
          {
            resolution: { id: 360, label: '360p' },
            size: 300,
            fileUrl: 'https://peertube701.pocketnet.app/hls/f-360.mp4',
          },
          {
            resolution: { id: 144, label: '144p' },
            size: 100,
            fileUrl: 'https://peertube701.pocketnet.app/hls/f-144.mp4',
          },
        ],
      },
    ],
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  resetOfflineLookup()
  h.auth = reactive({ getUserAddress: 'PMe', isUserAuthenticated: true })
  h.info.mockReset()
  h.subscriptions.mockReset().mockResolvedValue([])
  h.captions.mockReset().mockResolvedValue([])
  h.toast.mockReset()
  localStorage.clear()
})

export { h, item, fake, SOURCE, UUID, URL1, DAY, videoInfo }
