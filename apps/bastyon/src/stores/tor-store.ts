import { defineStore } from 'pinia'
import { markRaw } from 'vue'
import { isTauriEnv } from '@/helpers/tor/tor-platform'
import { TorSession } from '@/helpers/tor/tor-session'
import { changeTorRoute } from '@/helpers/tor/route-lifetime'

import {
  guardWebView,
  isAndroidApp,
  routeDeadline,
  isAndroidTor,
  torInvoke,
} from '@/helpers/tor/tor-bridge'
import {
  routingModeOf,
  readTorChoice,
  saveTorChoice,
  type TorRoutingMode,
} from '@/helpers/tor/tor-gate'
import {
  prepareTorRoute,
  protectRoute,
  routeProblem,
  type RouteProblem,
} from '@/helpers/tor/tor-startup'
import { isTorMediaPolicyApplied } from '@/helpers/tor/tor-media-policy'

import {
  type TorStatus,
  type TorStateSnapshot,
  type TorRequestedBridges,
  type TorErrorCode,
  type TorInstallProgress,
} from '@/helpers/tor/tor-types'
export * from '@/helpers/tor/tor-types'

import {
  loadBridgeKind,
  savedBridges,
  saveBridges,
  sendBridges,
  type BridgeConfig,
} from '@/helpers/tor/bridge-config'

const enabledListeners = new Set<() => void>()

/**
 * Tor включили (не при запуске с уже включённым): соединения, открытые до
 * этого напрямую, переоткрываются через Tor. Возвращает отписку.
 */
export function onTorEnabled(cb: () => void): () => void {
  enabledListeners.add(cb)
  return () => enabledListeners.delete(cb)
}

/** Вынесено, чтобы тесты стора подменяли перезагрузку. */
export const torStoreHooks = {
  reload: (): void => {
    if (typeof window !== 'undefined') window.location.reload()
  },
}

export const useTorStore = defineStore('tor', {
  state: () => ({
    /** Компьютер (Tor скачивается) или Android (Tor в APK, `builtin`). */
    available: isTauriEnv() || isAndroidTor(),
    builtin: isAndroidApp(),
    enabled: (isAndroidApp() || isTauriEnv()) && readTorChoice() !== false,
    disabling: false,
    routePending: isAndroidApp() || isTauriEnv(),
    routeProblem: null as RouteProblem | null,
    _prepared: false,
    _hydrated: false,
    status: 'off' as TorStatus,
    bootstrapPct: 0,
    message: null as string | null,
    socksPort: 9250,
    install: null as TorInstallProgress | null,
    useBridges: loadBridgeKind() !== 'none',
    bridgeKind: loadBridgeKind(),
    customBridges: savedBridges(),
    activeTransport: null as string | null,
    attempt: 0,
    country: null as string | null,
    stalled: false,
    fetchingBridges: false,
    requestingBridges: false,
    errorCode: null as TorErrorCode | null,
    /** Строки «Своих мостов», которые бэкенд не признал мостом. */
    rejectedBridges: [] as string[],
    installed: null as boolean | null,
    session: markRaw(new TorSession()),
  }),

  getters: {
    isReady(state): boolean {
      return routingModeOf(state) === 'tor'
    },
    /**
     * Пользователь включил Tor. Пока он не `ready`, запросы ждут
     * или падают — но не идут напрямую (V20). Медиа-политика тоже от этого флага.
     */
    wantsTor(state): boolean {
      return state.enabled || state.routePending
    },
    /**
     * Прямые загрузки окна запрещены. Для картинок есть отдельная схема.
     */
    mediaBypassesTor(state): boolean {
      return (
        state.routePending || (state.enabled && !(state.builtin && routingModeOf(state) === 'tor'))
      )
    },
    /** Нельзя предлагать обход, пока неизвестен маршрут окна или не прочитана настройка. */
    windowBlocked(state): boolean {
      return (
        state.routePending ||
        !!state.routeProblem ||
        (state.builtin && state.enabled && routingModeOf(state) !== 'tor')
      )
    },
    /** direct | tor | wait | failed — см. `helpers/tor/tor-gate`. */
    routingMode(state): TorRoutingMode {
      return routingModeOf(state)
    },
    /** Tor реально готов принимать трафик прямо сейчас. */
    shouldTorify(state): boolean {
      return routingModeOf(state) === 'tor'
    },
    isBusy(state): boolean {
      return (
        state.status === 'installing' ||
        state.status === 'starting' ||
        state.status === 'bootstrapping'
      )
    },
  },

  actions: {
    async prepareRoute(): Promise<void> {
      if (this._prepared || (!this.available && !this.builtin)) return
      const session = this.session
      if (session.preparing) return session.preparing
      this.routePending = true
      const op = session.operation
      session.preparing = prepareTorRoute(this.builtin).then((result) => {
        if (op !== session.operation) return
        this.available = result.available
        this.enabled = result.enabled
        if (result.problem) this.failRoute(result.problem)
        this._prepared = true
        this.routePending = false
      })
      await session.preparing
    },

    failStartup(error: unknown) {
      if (!(error instanceof Error) || !['tor_no_bridges', 'tor_bridges'].includes(error.message))
        return this.failRoute(routeProblem(error))
      // До этой версии могли сохраниться полностью отклоненные строки.
      // Не скрываем форму мостов за ошибкой WebView.
      this.status = 'failed'
      this.errorCode = error.message === 'tor_no_bridges' ? 'no_valid_bridges' : null
      this.message = error.message
      this.routePending = false
    },

    failRoute(problem: RouteProblem): void {
      this.enabled = true
      this.disabling = false
      this.routeProblem = problem
      this.status = 'failed'
      this.message = null
      this.routePending = false
    },

    async hydrate(): Promise<void> {
      const session = this.session
      if (session.hydrating) return session.hydrating
      if (this._hydrated) return
      session.hydrating = this.syncCore(true)
      try {
        await session.hydrating
      } finally {
        session.hydrating = undefined
      }
    },

    async refreshRoute(): Promise<void> {
      if (!this._hydrated) return this.hydrate()
      if (this.session.hydrating || this.routeProblem) return
      this.session.hydrating = this.syncCore()
      try {
        await this.session.hydrating
      } finally {
        this.session.hydrating = undefined
      }
    },

    async syncCore(initial = false): Promise<void> {
      const { session } = this
      const op = session.operation
      if (initial) await this.prepareRoute()
      if (!this.available || op !== session.operation || this.routePending) return
      if (this.routeProblem) return
      try {
        await this.subscribe()
        if (op !== session.operation) return
        if (initial) await this.pushBridges()
        if (op !== session.operation) return
        const snap = await routeDeadline(torInvoke<TorStateSnapshot>('tor_status'))
        if (op !== session.operation) return
        this.routeProblem = null
        this.applySnapshot(snap)
        this._hydrated = true
        if (this.enabled && this.status === 'off') await this.startCore(op)
      } catch (e) {
        if (op === session.operation && this.enabled) this.failStartup(e)
      }
    },

    async subscribe(): Promise<void> {
      await this.session.subscribe(
        (snap) => {
          if (this.enabled && snap.status !== 'off') this.applySnapshot(snap)
        },
        (progress) => {
          if (progress.generation != null && progress.generation !== this.session.generation) return
          if (this.requestingBridges || (this.enabled && this.status === 'installing'))
            this.install = progress.phase === 'ready' ? null : progress
        }
      )
    },

    applySnapshot(snap: TorStateSnapshot): void {
      if (this.routeProblem || this.routePending || !this.session.accept(snap)) return
      if (snap.status !== 'installing') this.install = null
      if (this.builtin && snap.status === 'ready' && !snap.webview_ready) {
        this.failRoute('window')
        return
      }
      if (snap.message === 'tor_webview') {
        this.failRoute('window')
        return
      }
      const lost = this.status === 'ready' && snap.status !== 'ready'
      this.status = snap.status
      if (lost) changeTorRoute()
      this.bootstrapPct = snap.bootstrap_pct
      this.message = null
      this.socksPort = snap.socks_port
      if (!this.session.configuring) {
        this.useBridges = snap.use_bridges
        this.bridgeKind = snap.bridge_kind
      }
      this.activeTransport = snap.active_transport ?? null
      this.attempt = snap.attempt ?? 0
      this.country = snap.country ?? null
      this.stalled = snap.stalled ?? false
      this.fetchingBridges = snap.fetching_bridges ?? false
      this.errorCode = snap.error_code ?? null
      if (
        this.enabled &&
        snap.status === 'failed' &&
        (this.errorCode === 'process_exited' || this.errorCode === 'local_transport')
      ) {
        const op = this.session.operation
        this.session.scheduleRecovery(() => {
          if (
            op === this.session.operation &&
            this.enabled &&
            !this.routeProblem &&
            this.status === 'failed' &&
            this.errorCode === snap.error_code
          )
            void this.restart()
        })
      }
    },

    beginChange(): number {
      this.disabling = false
      this.session.cancelRecovery()
      const op = ++this.session.operation
      this.routePending = true
      this.install = null
      changeTorRoute()
      return op
    },

    async enable(): Promise<void> {
      if (
        !this.available ||
        (this.enabled && (this.isBusy || this.isReady) && !this.session.stopping)
      )
        return
      const turnedOn = !this.enabled
      const op = this.beginChange()
      this.enabled = true
      this.status = 'starting'
      this.routeProblem = null
      if (turnedOn) {
        for (const cb of enabledListeners) {
          try {
            cb()
          } catch {
            // Остальные слушатели тоже должны получить сигнал.
          }
        }
      }
      try {
        if (this.session.stopping) {
          saveTorChoice(true)
          await this.session.stopping.catch(() => {})
        }
        if (op !== this.session.operation) return
        await protectRoute()
        if (op !== this.session.operation) return
        this._prepared = true
        await this.subscribe()
        if (op !== this.session.operation) return
        await this.pushBridges()
        if (op === this.session.operation) {
          this._hydrated = true
          await this.startCore(op)
        }
      } catch (e) {
        if (op === this.session.operation) this.failStartup(e)
      }
    },

    async startCore(op: number): Promise<void> {
      const { generation } = this.session
      this.routePending = false
      try {
        const snap = await torInvoke<TorStateSnapshot>(
          'tor_start',
          generation === undefined ? undefined : { generation }
        )
        if (op === this.session.operation) this.applySnapshot(snap)
      } catch (e) {
        if (op !== this.session.operation || this.status === 'ready') return
        if (e === 'tor_webview' || e === 'tor_unavailable') return this.failStartup(e)
        this.status = 'failed'
        this.message = null
      }
    },

    /**
     * `keepPolicy` — для перезапуска (мосты): CSP остаётся, перезагрузки нет.
     * Иначе, если медиа-политика была применена, документ перезагружается —
     * meta-CSP снять нельзя, а без этого картинки так и не загрузятся.
     */
    async disable(opts: { keepPolicy?: boolean } = {}): Promise<void> {
      const op = this.beginChange()
      this.disabling = true
      if (!saveTorChoice(false)) {
        this.failRoute('storage')
        return
      }
      try {
        if (this.available || isAndroidTor()) await this.session.stop(false)
      } catch (e) {
        if (op !== this.session.operation) return
        saveTorChoice(true)
        this.failStartup(e)
        return
      }
      if (op !== this.session.operation) return
      this.routeProblem = null
      this.status = 'off'
      this.disabling = false
      this.enabled = false
      this.routePending = false
      if (!opts.keepPolicy && isTorMediaPolicyApplied()) {
        torStoreHooks.reload()
      }
    },

    retryRoute(): void {
      if (this.available && this.session.registrationFailed && this.enabled) {
        this.routeProblem = null
        this._hydrated = false
        void this.hydrate()
        return
      }
      torStoreHooks.reload()
    },

    async refreshInstalled(): Promise<void> {
      if (!this.available) return
      this.installed = await torInvoke<boolean>('tor_installed').catch(() => null)
    },

    /**
     * «Удалить» в настройках → «Модули». Только выключенный: файлы работающего
     * tor не удалить. Скачается снова, когда Tor включат. false — не вышло.
     */
    async uninstall(): Promise<boolean> {
      if (!this.available || this.builtin || this.enabled) return false
      try {
        await torInvoke('tor_uninstall')
        return true
      } catch {
        return false
      } finally {
        await this.refreshInstalled()
      }
    },

    async toggle(): Promise<void> {
      if (this.enabled && !this.session.stopping) {
        await this.disable()
      } else {
        await this.enable()
      }
    },

    async pushBridges(opts?: BridgeConfig): Promise<void> {
      const { session } = this
      const op = session.operation
      if (session.configuring) await session.configuring.catch(() => {})
      if (op !== session.operation || !this.available) throw new Error('tor_cancelled')
      const kind = opts?.kind ?? this.bridgeKind
      const custom = opts?.customBridges ?? this.customBridges
      const task = sendBridges(kind, custom)
      session.configuring = task
      try {
        const result = await task
        if (op !== session.operation) throw new Error('tor_cancelled')
        if (opts) {
          const text = kind === 'custom' ? result.accepted.join('\n') : this.customBridges
          try {
            saveBridges(kind, text)
          } catch {
            await sendBridges(this.bridgeKind, this.customBridges)
            throw new Error('tor_storage')
          }
          this.bridgeKind = kind
          this.useBridges = kind !== 'none'
          this.customBridges = text
        }
        // An acknowledgement is not a route event. Do not mask a concurrent Ready.
        if (session.generation === undefined) session.generation = result.snapshot.generation
        this.rejectedBridges = kind === 'custom' ? result.rejected : []
      } finally {
        if (session.configuring === task) session.configuring = undefined
      }
    },

    async requestBridges(): Promise<TorRequestedBridges> {
      if (!this.available || this.routeProblem || this.routePending || this.requestingBridges)
        throw new Error('tor_busy')
      this.requestingBridges = true
      try {
        return await this.session.requestBridges(this.status === 'ready')
      } finally {
        this.requestingBridges = false
        if (this.status !== 'installing') this.install = null
      }
    },

    async applyAndRestart(opts: BridgeConfig): Promise<void> {
      if (this.session.configuring || this.routePending || this.routeProblem)
        throw new Error('tor_busy')
      const op = this.session.operation
      await this.pushBridges(opts)
      if (op !== this.session.operation) throw new Error('tor_cancelled')
      if (this.enabled) await this.restart(true)
    },

    /**
     * Перезапуск с новыми мостами («Применить», «Повторить»). `enabled` не
     * сбрасывается: раньше перезапуск шёл через `disable()`, routingMode на это
     * время становился `direct`, и запросы, ждавшие Tor (RPC с подписью, /sync
     * с токеном), уходили напрямую. Rust тоже помнит, что Tor включён.
     */
    async restart(configured = false): Promise<void> {
      if (!this.available || !this.enabled || this.routeProblem || this.session.stopping) return
      const op = this.beginChange()
      this.status = 'starting'
      this.stalled = false
      this.errorCode = null
      try {
        if (!configured) await this.pushBridges()
        if (op !== this.session.operation) return
        await this.session.stop(true)
        if (op !== this.session.operation) return
        if (this.builtin) await guardWebView()
        if (op === this.session.operation) {
          this._hydrated = true
          await this.startCore(op)
        }
      } catch (e) {
        if (op === this.session.operation) this.failStartup(e)
      }
    },
  },
})
