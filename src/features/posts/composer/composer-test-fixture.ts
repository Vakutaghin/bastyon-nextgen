// Композер поста целиком: черновик в режиме создания, префилл при правке
// (видимость, язык и ссылка оригинала не теряются — V36), репост, триал
// только публичный, «платным подписчикам» — только при цене подписки,
// опрос (при правке — опубликованный как есть), ссылка и видео в `u`,
// и сама публикация: вход → проверка → картинки → sendPost → pending-пост →
// сброс → обновление ленты. Валидация, теги, опрос и разбор ссылок —
// настоящие модули; сеть, сторы и загрузка картинок подменены.

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, vi } from 'vitest'
import { reactive } from 'vue'

const mocks = vi.hoisted(() => ({
  auth: null as unknown as {
    isUserAuthenticated: boolean
    getUserAddress: string | null
    getUserState: { trial?: boolean } | null
    getKeyPair: { privateKey: string } | null
  },
  imagesBusy: null as unknown as { value: boolean },
  images: null as unknown as { value: string[] },
  setFromUrls: vi.fn(),
  clearImages: vi.fn(),
  sendPost: vi.fn(),
  uploadImages: vi.fn(),
  fetchAccountSettings: vi.fn(),
  openAuthModal: vi.fn(),
  addPending: vi.fn(),
  invalidateQueries: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  haptic: vi.fn(),
  uploadAudio: vi.fn(),
}))

// IndexedDB черновика — в памяти; счётчик записей по ключам.
const idb = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  writes: new Map<string, number>(),
}))
// Монеты на комиссию заранее — без сети.
vi.mock('@/blockchain/core/transactions/unspents-manager', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/blockchain/core/transactions/unspents-manager')>()),
  prefetchFeeUnspents: vi.fn(),
}))
vi.mock('@/db/apis/settings-api', () => ({
  settingsAPI: {
    get: async (key: string) => idb.store.get(key),
    set: async (key: string, value: unknown) => {
      idb.store.set(key, value)
      idb.writes.set(key, (idb.writes.get(key) ?? 0) + 1)
      return key
    },
    remove: async (key: string) => {
      idb.store.delete(key)
    },
  },
}))

vi.mock('vue-i18n', async () => {
  const { ref: vueRef } = await import('vue')
  return { useI18n: () => ({ locale: vueRef('ru') }) }
})
vi.mock('@tanstack/vue-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
}))
vi.mock('@/blockchain', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/services/toast/app-toast', () => ({
  appToast: { error: mocks.toastError, success: mocks.toastSuccess },
}))
vi.mock('@/helpers/api/account-settings', async (original) => ({
  ...(await original<typeof import('@/helpers/api/account-settings')>()),
  fetchAccountSettings: mocks.fetchAccountSettings,
}))
vi.mock('@/helpers/common/haptics', () => ({ haptic: mocks.haptic }))
vi.mock('@/services/image-upload-service', async (original) => ({
  ImageUploadError: (await original<typeof import('@/services/image-upload-service')>())
    .ImageUploadError,
  uploadImages: mocks.uploadImages,
}))
vi.mock('@/stores', () => ({
  useModalStore: () => ({ openAuthModal: mocks.openAuthModal }),
  usePendingPostsStore: () => ({ addPending: mocks.addPending }),
  pendingPostDeadline: (createdAt: number, scheduledAt?: number) =>
    Math.max(createdAt, scheduledAt ?? 0) + 60_000,
}))
vi.mock('@/i18n', () => ({ t: (key: string) => key }))
vi.mock('@/features/posts/post-sender', () => ({ sendPost: mocks.sendPost }))
// Записи аудио-поста: список настоящий, видеосервер — нет.
vi.mock('@/services/peertube/peertube-video-service', async (original) => ({
  ...(await original<typeof import('@/services/peertube/peertube-video-service')>()),
  uploadVideoToPeertube: mocks.uploadAudio,
}))
vi.mock('@/services/peertube/peertube-videos', async (original) => ({
  ...(await original<typeof import('@/services/peertube/peertube-videos')>()),
  saveVideoCover: vi.fn(async () => {}),
  getInstanceVideoCover: vi.fn(async () => null),
}))
vi.mock('./audio-file', async (original) => ({
  ...(await original<typeof import('./audio-file')>()),
  audioDuration: async () => 60,
}))
// Картинки: сжатие и canvas здесь ни при чём — только base64-список.
vi.mock('./use-post-images', async () => {
  const { ref: vueRef, computed: vueComputed } = await import('vue')
  return {
    usePostImages: () => {
      const list = vueRef<string[]>([])
      mocks.images = list
      mocks.imagesBusy = vueRef(false)
      return {
        images: list,
        busy: mocks.imagesBusy,
        full: vueComputed(() => false),
        base64List: vueComputed(() => list.value),
        addFiles: vi.fn(),
        remove: vi.fn(),
        rotate: vi.fn(),
        replace: vi.fn(),
        clear: () => {
          mocks.clearImages()
          list.value = []
        },
        setFromUrls: mocks.setFromUrls,
      }
    },
  }
})

import { usePostComposer, type UsePostComposerOptions } from './use-post-composer'

const ME = 'PMe'
const TEXT = 'Вчера съездили на море, вода тёплая'

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function compose(options: UsePostComposerOptions = {}) {
  return usePostComposer(options)
}

function fillValidPost(c: ReturnType<typeof usePostComposer>, text = TEXT) {
  c.onMessageInput(text)
  c.addTag('море')
}

beforeEach(() => {
  localStorage.clear()
  idb.store.clear()
  idb.writes.clear()
  mocks.auth = reactive({
    isUserAuthenticated: true,
    getUserAddress: ME,
    getUserState: { trial: false },
    getKeyPair: { privateKey: 'priv' },
  })
  mocks.setFromUrls.mockReset()
  mocks.clearImages.mockReset()
  mocks.sendPost.mockReset().mockResolvedValue('tx-new')
  mocks.uploadImages
    .mockReset()
    .mockImplementation(async (list: string[]) => list.map((_, i) => `https://img/${i}.jpg`))
  mocks.fetchAccountSettings.mockReset().mockResolvedValue({})
  setActivePinia(createPinia())
  mocks.openAuthModal.mockReset()
  mocks.addPending.mockReset()
  mocks.invalidateQueries.mockReset().mockResolvedValue(undefined)
  mocks.toastError.mockReset()
  mocks.toastSuccess.mockReset()
  mocks.haptic.mockReset()
})

export { compose, fillValidPost, flush, mocks, idb, ME, TEXT }
