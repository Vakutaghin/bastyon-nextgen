import { defineStore } from 'pinia'
import { fileActions, fileState } from './ipfs/files'
import { viewerActions, saveListeners } from './ipfs/viewer'
import {
  tauriInvoke,
  tauriListen,
  type IpfsStatus,
  type IpfsInstallProgress,
  type IpfsModalPhase,
  type IpfsStateSnapshot,
} from './ipfs/bridge'
import { IPFS_GATEWAY } from '@/helpers/ipfs/ipfs-viewer'
import { pickGatewaySource, type IpfsConsent } from '@/helpers/ipfs/ipfs-tier'
import { routeSignal } from '@/helpers/tor/route-lifetime'
import { ipfsBlocked } from '@/helpers/ipfs/ipfs-route'
export type * from './ipfs/bridge'

// Оркестрация докачиваемого модуля Kubo (Tier 1) + fallback на публичный шлюз
// (Tier 0). Клон паттерна tor-store: грубый `status` + тонкий `install`-прогресс,
// подписка на события бэкенда, идемпотентный `ensureRunning`.

/** Выбор пользователя в consent-модалке: установить / явный отказ / закрыл. */
type ConsentChoice = 'install' | 'decline' | 'dismiss'

const LS_CONSENT = 'ipfs:consent'
/**
 * Нода работала, и её не выключали: после перезапуска приложения (в том числе
 * обновлением) она поднимается сама. Иначе «Мои файлы» переставали раздаваться,
 * а модуль выглядел слетевшим.
 */
const LS_RUN = 'ipfs:run'
/** Щедрый потолок ожидания: скачивание ~80 МБ + init + старт демона. */
const ENSURE_TIMEOUT_MS = 10 * 60 * 1000
/** После неудачного ensure не долбим бэкенд на каждый клик — окно тишины. */
const FAIL_COOLDOWN_MS = 30 * 1000

function isTauriEnv(): boolean {
  if (typeof window === 'undefined') return false
  if ('__TAURI__' in window) return true
  if ('__TAURI_INTERNALS__' in window) return true
  if ('__TAURI_METADATA__' in window) return true
  try {
    return Object.keys(window).some((k) => k.startsWith('__TAURI'))
  } catch {
    return false
  }
}

function loadConsent(): IpfsConsent {
  try {
    const raw = localStorage.getItem(LS_CONSENT)
    if (raw === 'accepted' || raw === 'declined') return raw
  } catch {
    // localStorage недоступен — считаем согласие неизвестным
  }
  return 'unknown'
}

function persistConsent(v: IpfsConsent): void {
  try {
    localStorage.setItem(LS_CONSENT, v)
  } catch {
    // не критично: не сохранили выбор — переспросим на следующем клике
  }
}

/** Нет записи — как с согласием: кто ставил модуль, тот пользовался нодой. */
function loadRun(consent: IpfsConsent): boolean {
  try {
    const raw = localStorage.getItem(LS_RUN)
    if (raw !== null) return raw === '1'
  } catch {
    // localStorage недоступен — решаем по согласию
  }
  return consent === 'accepted'
}

function persistRun(on: boolean): void {
  try {
    localStorage.setItem(LS_RUN, on ? '1' : '0')
  } catch {
    // не критично: в худшем случае нода не поднимется сама
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('ipfs ensure timeout')), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e) => {
        clearTimeout(t)
        reject(e)
      }
    )
  })
}

export const useIpfsStore = defineStore('ipfs', {
  state: () => ({
    available: isTauriEnv(),
    status: 'off' as IpfsStatus,
    gatewayPort: 0,
    message: null as string | null,
    installed: false,
    ...fileState(),
    install: null as IpfsInstallProgress | null,
    consent: loadConsent() as IpfsConsent,
    modalOpen: false,
    modalPhase: 'consent' as IpfsModalPhase,
    _subscribed: false,
    _stateUnlisten: null as (() => void) | null,
    _installUnlisten: null as (() => void) | null,
    _saveUnlisten: null as (() => void) | null,
    _ensurePromise: null as Promise<number | null> | null,
    // Одна consent-сессия на все конкурентные клики (иначе второй затрёт resolver
    // первого и его промис зависнет навсегда).
    _consentPromise: null as Promise<ConsentChoice> | null,
    _decisionResolver: null as ((choice: ConsentChoice) => void) | null,
    // Кнопка Cancel в прогресс-модалке: перестать ЖДАТЬ (докачка идёт в фоне).
    _cancelResolver: null as (() => void) | null,
    _cancelPromise: null as Promise<null> | null,
    _ensureWaiters: 0,
    _lastFailedAt: 0,
    _autostarted: false,
  }),

  getters: {
    localBase(state): string {
      return `http://127.0.0.1:${state.gatewayPort}`
    },
    busy(state): boolean {
      return state.status === 'installing' || state.status === 'starting'
    },
    /**
     * Tor включён — IPFS не работает: Kubo, узел в окне и шлюзы ходят мимо Tor.
     * Не только при готовом Tor: пока он подключается или не смог, нода
     * точно так же светила бы настоящий IP.
     */
    torActive(): boolean {
      return ipfsBlocked()
    },
  },

  actions: {
    ...fileActions,
    ...viewerActions,
    async hydrate(): Promise<void> {
      if (!this.available) return
      await this.subscribe()
      try {
        const snap = await tauriInvoke<IpfsStateSnapshot>('ipfs_status')
        this.applySnapshot(snap)
        if (this.torActive) return
        if (this.status === 'running') void this.refreshPinService()
        else this._autostart()
      } catch {
        // бэкенд ещё не готов — подтянем при первом действии
      }
    },

    /**
     * Поднять ноду при запуске приложения, если её не выключали. Раз за сессию,
     * только установленную (без скачивания) и не под Tor: Kubo ходит в сеть
     * мимо Tor.
     */
    _autostart(): void {
      if (this._autostarted) return
      this._autostarted = true
      if (!this.installed || this.status !== 'off' || this.consent !== 'accepted') return
      if (!loadRun(this.consent) || this.torActive) return
      void this.ensureRunning()
    },

    async subscribe(): Promise<void> {
      if (this._subscribed) return
      this._subscribed = true
      try {
        this._stateUnlisten = await tauriListen<IpfsStateSnapshot>('ipfs:state', (snap) => {
          this.applySnapshot(snap)
        })
        this._installUnlisten = await tauriListen<IpfsInstallProgress>(
          'ipfs:install-progress',
          (progress) => {
            this.install = progress.phase === 'ready' ? null : progress
          }
        )
        this._saveUnlisten = await tauriListen<{
          id: string
          received: number
          total: number | null
        }>('ipfs:save-progress', (p) => saveListeners.get(p.id)?.(p.received, p.total))
      } catch (e) {
        // Подписка не удалась (возможно, частично: первый listen прошёл, второй
        // нет) — снимаем то, что успело повеситься, иначе следующий hydrate
        // повесил бы `ipfs:state` второй раз.
        this._stateUnlisten?.()
        this._stateUnlisten = null
        this._installUnlisten?.()
        this._installUnlisten = null
        this._saveUnlisten?.()
        this._saveUnlisten = null
        this._subscribed = false
        throw e
      }
    },

    applySnapshot(snap: IpfsStateSnapshot): void {
      this.status = snap.status
      this.gatewayPort = snap.gateway_port
      this.message = snap.message ?? null
      this.installed = snap.installed
      // Прогресс скачивания — только пока идёт установка: после отмены или
      // ошибки полоска не должна застывать на последнем проценте.
      if (snap.status !== 'installing') this.install = null
    },

    setConsent(v: IpfsConsent): void {
      this.consent = v
      persistConsent(v)
    },

    openModal(phase: IpfsModalPhase): void {
      this.modalPhase = phase
      this.modalOpen = true
    },

    closeModal(): void {
      // Закрытие во время consent (крестик/маска/Esc) = «в этот раз через
      // публичный шлюз», НО без запоминания отказа — на следующем клике снова
      // предложим (dismiss ≠ явный decline).
      if (this.modalOpen && this.modalPhase === 'consent') {
        this._resolveDecision('dismiss')
      }
      this.modalOpen = false
    },

    showDesktopOnly(): void {
      this.openModal('desktop-only')
    },

    openPinConfig(): void {
      this.openModal('pin-config')
      void this.refreshPinService()
    },

    /** При включённом Tor не открываем публичный шлюз (деанон) — просим локальную ноду. */
    showTorBlocked(): void {
      this.openModal('tor-blocked')
    },

    // --- явное управление из хедера ---
    /** Установить (согласие явное) + запустить. Прогресс показывает хедер инлайном. */
    async enable(): Promise<void> {
      if (!this.available) {
        this.showDesktopOnly()
        return
      }
      this.setConsent('accepted')
      await this.ensureRunning()
    },

    /** `remember: false` — гасит приложение (включили Tor), а не человек: при следующем запуске нода поднимется. */
    async stop(opts: { remember?: boolean } = {}): Promise<void> {
      if (!this.available) return
      if (opts.remember !== false) persistRun(false)
      try {
        const snap = await tauriInvoke<IpfsStateSnapshot>('ipfs_stop')
        this.applySnapshot(snap)
      } catch (e) {
        this.message = String(e)
      }
    },

    async uninstall(): Promise<void> {
      if (!this.available) return
      try {
        const snap = await tauriInvoke<IpfsStateSnapshot>('ipfs_uninstall')
        this.applySnapshot(snap)
        // Сброс согласия: после удаления снова спросим на следующем клике.
        this.setConsent('unknown')
        persistRun(false)
      } catch (e) {
        this.message = String(e)
      }
    },

    // --- кнопки consent-модалки ---
    chooseInstall(): void {
      this._resolveDecision('install')
    },
    /** Явный выбор «через публичный шлюз» — запоминаем отказ. */
    choosePublic(): void {
      this._resolveDecision('decline')
    },
    _resolveDecision(choice: ConsentChoice): void {
      const r = this._decisionResolver
      this._decisionResolver = null
      this._consentPromise = null
      if (r) r(choice)
    },

    /** Кнопка Cancel в прогресс-модалке: прекратить ожидание установки. */
    cancelInstall(): void {
      const r = this._cancelResolver
      this._cancelResolver = null
      if (r) r()
    },

    /**
     * Отменить саму установку: скачивание прерывается, недокачанное удаляется.
     * Ссылка, ради которой ставили, откроется через публичный шлюз, а согласие
     * сбрасывается — на следующем клике спросим снова, а не начнём качать молча.
     */
    async abortInstall(): Promise<void> {
      this.setConsent('unknown')
      this.cancelInstall()
      try {
        await tauriInvoke('ipfs_cancel_install')
      } catch {
        // бэкенд не ответил — установка завершится сама, ждать её уже некому
      }
    },

    /** Одна consent-сессия: конкурентные клики ждут один и тот же диалог. */
    askConsent(): Promise<ConsentChoice> {
      if (this._consentPromise) return this._consentPromise
      this._consentPromise = new Promise<ConsentChoice>((resolve) => {
        this._decisionResolver = resolve
      })
      this.openModal('consent')
      return this._consentPromise
    },

    /** Идемпотентно: установить (если нужно) + запустить демон. Порт или null. */
    async ensureRunning(): Promise<number | null> {
      if (this.torActive) {
        this.showTorBlocked()
        return null
      }
      if (this.status === 'running' && this.gatewayPort) return this.gatewayPort
      if (this._ensurePromise) return this._ensurePromise
      const route = routeSignal()
      this._ensurePromise = (async () => {
        try {
          const snap = await withTimeout(
            tauriInvoke<IpfsStateSnapshot>('ipfs_ensure'),
            ENSURE_TIMEOUT_MS
          )
          if (route.aborted || this.torActive) {
            if (this.torActive && snap.status === 'running') await this.stop({ remember: false })
            return null
          }
          this.applySnapshot(snap)
          if (snap.status === 'running') {
            persistRun(true)
            return snap.gateway_port
          }
          // Установку отменили (abortInstall) — это не сбой, паузы не нужно.
          if (snap.status === 'off') return null
          // Не running без исключения (напр. демон не поднялся) — фиксируем как
          // фейл, иначе _recentlyFailed() не даёт cooldown и ensure долбится.
          this.status = 'failed'
          this._lastFailedAt = Date.now()
          return null
        } catch (e) {
          if (route.aborted || this.torActive) return null
          this.status = 'failed'
          this.message = String(e)
          this._lastFailedAt = Date.now()
          return null
        } finally {
          this._ensurePromise = null
        }
      })()
      return this._ensurePromise
    },

    /**
     * Гонка «дождаться установки» против кнопки Cancel (докачка не прерывается).
     * Конкурентные вызовы делят ОДИН cancel-промис: иначе второй клик перезаписал
     * бы резолвер, Cancel отпускал бы только последнего ждущего, а первый
     * досиживал бы до 10 мин и потом закрывал бы чужую модалку.
     */
    _ensureOrCancel(): Promise<number | null> {
      if (!this._cancelPromise) {
        this._cancelPromise = new Promise<null>((resolve) => {
          this._cancelResolver = () => resolve(null)
        })
      }
      const cancelled = this._cancelPromise
      const waiters = ++this._ensureWaiters
      void waiters
      return Promise.race([this.ensureRunning(), cancelled]).finally(() => {
        if (--this._ensureWaiters <= 0) {
          this._ensureWaiters = 0
          this._cancelPromise = null
          this._cancelResolver = null
        }
      })
    },

    _recentlyFailed(): boolean {
      return this.status === 'failed' && Date.now() - this._lastFailedAt < FAIL_COOLDOWN_MS
    },

    /**
     * Главная точка для перехватчика ссылок: вернуть базовый URL шлюза.
     * Локальная нода (Tier 1) при готовности/согласии, иначе публичный (Tier 0).
     */
    async resolveGateway(): Promise<string> {
      const src = pickGatewaySource({
        available: this.available,
        running: this.status === 'running',
        hasPort: this.gatewayPort > 0,
        consent: this.consent,
      })

      if (src === 'public') return IPFS_GATEWAY
      if (src === 'local') return this.localBase
      // Устойчивый недавний фейл — не долбим ensure, идём на публичный шлюз.
      if (src === 'ensure' && this._recentlyFailed()) return IPFS_GATEWAY

      if (src === 'ask') {
        const choice = await this.askConsent()
        if (choice === 'decline') {
          this.setConsent('declined')
          this.closeModal()
          return IPFS_GATEWAY
        }
        if (choice === 'dismiss') {
          // consent остаётся unknown — предложим снова на следующем клике
          this.closeModal()
          return IPFS_GATEWAY
        }
        this.setConsent('accepted')
      }

      // src === 'ensure' или пользователь только что согласился — ставим/запускаем.
      this.openModal('progress')
      const port = await this._ensureOrCancel()
      // Закрываем только СВОЮ прогресс-модалку: пока ждали, пользователь мог
      // открыть другую (pin-config) — её не трогаем.
      if (this.modalPhase === 'progress') this.closeModal()
      return port ? this.localBase : IPFS_GATEWAY
    },
  },
})
