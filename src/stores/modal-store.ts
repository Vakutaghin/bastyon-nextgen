import { defineStore } from 'pinia'
import { isPageOverlaid } from '@/composables/use-page-overlay'
import { POST_MODAL_SCROLL_POSITION_KEY } from '@/blockchain/constants/storage'
import type { GetTopFeedPost as Post } from '@/types/rpc-responses/get-top-feed'
import type {
  ComposerMode,
  ComposerSource,
  ComposerSharePrefill,
  ComposerVideoPrefill,
} from '@/features/posts/composer-source'
import type { VaultIssue } from '@/blockchain/storage/vault/vault-open'
import type { UnlockPhase } from '@/blockchain/storage/vault/vault-unlock'

/** Куда в окне поста перейти сразу: комментарий (с веткой) и, может быть, ответ на него. */
export interface PostModalTarget {
  commentId: string
  /** Корневой комментарий ветки, если цель — ответ: ветку надо раскрыть. */
  parentId?: string
  /** Сразу открыть форму ответа на этот комментарий. */
  reply?: boolean
}

interface ImageGalleryState {
  isOpen: boolean
  images: string[]
  index: number
  scrollPosition: number
}

export const useModalStore = defineStore('modal', {
  state: () => ({
    postModal: {
      isOpen: false,
      post: null as Post | null,
      scrollPosition: 0,
      /** Видео поста запускается сразу: окно открыли нажатием на ролик. */
      autoplay: false,
      /** Комментарий, к которому прокрутить, — окно открыли из уведомления. */
      target: null as PostModalTarget | null,
      /** Номер открытия: то же окно, открытое заново, — заново и переход к цели. */
      openSeq: 0,
    },
    imageGallery: {
      isOpen: false,
      images: [] as string[],
      index: 0,
      scrollPosition: 0,
    } as ImageGalleryState,
    // Модальное окно авторизации (управляется через store для вызова из любой части приложения)
    authModal: {
      isOpen: false,
      mode: 'login' as 'login' | 'register',
    },
    // Модальное окно композера поста (создание / редактирование / репост)
    postComposerModal: {
      isOpen: false,
      mode: 'create' as ComposerMode,
      repostText: '',
      source: null as ComposerSource | null,
      /** Новый пост с уже загруженным видео (из «Моих видео»). */
      video: null as ComposerVideoPrefill | null,
      /** Новый пост с готовым текстом и картинками («Поделиться в Bastyon» из приложения). */
      share: null as ComposerSharePrefill | null,
    },
    // P0-1: недискардимая модалка разблокировки сейфа (passphrase-режим).
    // Только UI-состояние; резолвер unlock живёт в vault-unlock.ts (module-scope).
    vaultUnlock: {
      isOpen: false,
      phase: 'passphrase' as UnlockPhase,
      issue: undefined as VaultIssue | undefined,
    },
  }),

  actions: {
    /**
     * Открывает модалку авторизации
     */
    openAuthModal(mode: 'login' | 'register' = 'login'): void {
      this.authModal.mode = mode
      this.authModal.isOpen = true
    },

    /**
     * Закрывает модалку авторизации
     */
    closeAuthModal(): void {
      this.authModal.isOpen = false
    },

    /**
     * Открывает модалку композера поста.
     * @param options.mode  create (по умолчанию) / edit / repost
     * @param options.source источник для edit/repost (пост из ленты)
     * @param options.video уже загруженное своё видео для нового поста
     */
    openPostComposerModal(
      options: {
        mode?: ComposerMode
        repostText?: string
        source?: ComposerSource | null
        video?: ComposerVideoPrefill | null
        share?: ComposerSharePrefill | null
      } = {}
    ): void {
      this.postComposerModal.mode = options.mode ?? 'create'
      this.postComposerModal.repostText = options.repostText ?? ''
      this.postComposerModal.source = options.source ?? null
      this.postComposerModal.video = options.video ?? null
      this.postComposerModal.share = options.share ?? null
      this.postComposerModal.isOpen = true
    },

    /**
     * Закрывает модалку композера поста
     */
    closePostComposerModal(): void {
      this.postComposerModal.repostText = ''
      this.postComposerModal.isOpen = false
    },

    /** Открывает модалку сейфа (вызывается мостом vault-unlock): ввод passphrase или reset. */
    openVaultUnlock(phase: UnlockPhase = 'passphrase', issue?: VaultIssue): void {
      this.vaultUnlock.issue = issue
      this.vaultUnlock.phase = phase
      this.vaultUnlock.isOpen = true
    },

    /** Закрывает модалку разблокировки сейфа. */
    closeVaultUnlock(): void {
      this.vaultUnlock.isOpen = false
    },

    /**
     * Открывает модалку с постом
     */
    openPostModal(
      post: Post,
      options: { autoplay?: boolean; target?: PostModalTarget } = {}
    ): void {
      // Сохраняем позицию скролла
      const scrollTop =
        window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop
      this.postModal.scrollPosition = scrollTop

      // Сохраняем в sessionStorage как резерв
      try {
        sessionStorage.setItem(POST_MODAL_SCROLL_POSITION_KEY, String(scrollTop))
      } catch (e) {
        // Игнорируем ошибки sessionStorage
      }

      this.postModal.post = post
      this.postModal.autoplay = !!options.autoplay
      this.postModal.target = options.target ?? null
      this.postModal.openSeq++
      this.postModal.isOpen = true
    },

    /**
     * Закрывает модалку с постом
     */
    closePostModal(options: { restoreScroll?: boolean } = {}): void {
      this.postModal.isOpen = false
      this.postModal.post = null
      this.postModal.autoplay = false
      this.postModal.target = null

      // Ушли из окна на другую страницу — её прокрутку не трогаем.
      if (options.restoreScroll === false) return

      // Восстанавливаем позицию скролла
      requestAnimationFrame(() => {
        window.scrollTo({
          top: this.postModal.scrollPosition,
          left: 0,
          behavior: 'instant',
        })
      })
    },

    /**
     * Открывает галерею изображений
     */
    openImageGallery(images: string[], index: number = 0): void {
      const scrollTop =
        window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop
      this.imageGallery.scrollPosition = scrollTop
      this.imageGallery.images = images
      this.imageGallery.index = index
      this.imageGallery.isOpen = true
    },

    /**
     * Закрывает галерею изображений
     */
    closeImageGallery(): void {
      this.imageGallery.isOpen = false
      const scrollPosition = this.imageGallery.scrollPosition

      // Убираем блокировки скролла. overflow не трогаем, пока страницу держит
      // полноэкранный оверлей (мессенджер, меню): это его блокировка, не наша (N36).
      const ensureScrollUnlocked = (): void => {
        if (!isPageOverlaid.value && document.body.style.overflow === 'hidden') {
          document.body.style.overflow = ''
        }
        if (document.body.style.position === 'fixed') {
          document.body.style.position = ''
          document.body.style.top = ''
        }
        if (document.documentElement.style.overflow === 'hidden') {
          document.documentElement.style.overflow = ''
        }

        window.scrollTo({
          top: scrollPosition,
          left: 0,
          behavior: 'instant',
        })
      }

      ensureScrollUnlocked()
      requestAnimationFrame(() => {
        ensureScrollUnlocked()
        requestAnimationFrame(() => {
          ensureScrollUnlocked()
        })
      })
    },

    /**
     * Обновляет индекс в галерее
     */
    setImageGalleryIndex(index: number): void {
      this.imageGallery.index = index
    },
  },
})
