import { beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  auth: { getKeyPair: { privateKey: 'k' } as unknown, getUserAddress: 'PMe' as string | null },
  openAuthModal: vi.fn(),
  ensureToken: vi.fn(async () => ({ access_token: 'AT' })),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  track: vi.fn(),
}))

// Монеты на комиссию заранее — без сети.
vi.mock('@/blockchain/core/transactions/unspents-manager', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/blockchain/core/transactions/unspents-manager')>()),
  prefetchFeeUnspents: vi.fn(),
}))
vi.mock('@/services/peertube/peertube-videos', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/peertube/peertube-videos')>()),
  // Обложка от видеосервера — без сети.
  getInstanceVideoCover: vi.fn(async () => null),
}))
vi.mock('@/i18n', () => ({
  t: (k: string) => k,
  i18n: { global: { locale: { value: 'ru' } } },
}))
vi.mock('@/blockchain/store/auth-store', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/stores/modal-store', () => ({
  useModalStore: () => ({ openAuthModal: mocks.openAuthModal }),
}))
vi.mock('@/services/toast/app-toast', () => ({
  appToast: { success: mocks.toastSuccess, error: mocks.toastError, info: vi.fn() },
}))
vi.mock('@/helpers/common/haptics', () => ({ haptic: vi.fn() }))
// Пост в сеть — через deps.send; здесь только чтобы не тянуть блокчейн.
vi.mock('@/features/posts/post-sender', () => ({ sendPost: vi.fn() }))
vi.mock('@/features/posts/pending-post', () => ({
  trackPendingPost: mocks.track,
}))
vi.mock('@/services/peertube/peertube-auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/peertube/peertube-auth')>()),
  buildPeertubeSignature: () => ({ signature: 'sig' }),
  ensurePeertubeToken: mocks.ensureToken,
}))

const file = (name = 'Отпуск 2026.mp4', size = 1000) =>
  new File([new Uint8Array(size)], name, { type: 'video/mp4' })

const RESULT = {
  pointer: 'peertube://pt.host/uuid1',
  host: 'pt.host',
  uuid: 'uuid1',
  isAudio: false,
}

/** Загрузка, которую тест отпускает сам. */
function controllableUpload() {
  let finish: (v: typeof RESULT) => void = () => {}
  let fail: (e: unknown) => void = () => {}
  let progress: (p: { percent: number }) => void = () => {}
  const upload = vi.fn(
    (params: { onProgress?: (p: { percent: number }) => void; name?: string }) =>
      new Promise<typeof RESULT>((resolve, reject) => {
        finish = resolve
        fail = reject
        progress = (p) => params.onProgress?.(p)
      })
  )
  return {
    upload,
    finish: (v = RESULT) => finish(v),
    fail: (e: unknown) => fail(e),
    progress: (percent: number) => progress({ percent }),
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocks.auth.getKeyPair = { privateKey: 'k' }
  mocks.auth.getUserAddress = 'PMe'
})

export { mocks, file, RESULT, controllableUpload }
