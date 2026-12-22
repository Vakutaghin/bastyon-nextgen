import type { TorInstallProgress, TorStateSnapshot, TorRequestedBridges } from './tor-types'
import { routeDeadline, torInvoke, torListen } from './tor-bridge'

/** Один экземпляр на Pinia. Долгий start не удерживает очередь остановки. */
export class TorSession {
  operation = 0
  revision = 0
  generation?: number
  preparing?: Promise<void>
  hydrating?: Promise<void>
  stopping?: Promise<TorStateSnapshot | undefined>
  configuring?: Promise<unknown>
  subscribed = false
  registrationFailed = false
  private registering?: Promise<void>
  private recovery?: ReturnType<typeof setTimeout>
  private attempts: number[] = []

  cancelRecovery() {
    clearTimeout(this.recovery)
    this.recovery = undefined
  }

  scheduleRecovery(restart: () => void) {
    if (this.recovery !== undefined) return
    this.attempts = this.attempts.filter((at) => Date.now() - at < 300_000)
    if (this.attempts.length >= 2) return
    this.recovery = setTimeout(
      () => {
        this.recovery = undefined
        this.attempts.push(Date.now())
        restart()
      },
      this.attempts.length ? 5000 : 1000
    )
  }

  accept(snap?: TorStateSnapshot): boolean {
    if (snap?.revision === undefined) return this.revision === 0
    if (snap.revision <= this.revision) return false
    this.revision = snap.revision
    this.generation = snap.generation
    return true
  }

  async requestBridges(throughTor: boolean) {
    const { operation, generation = 0 } = this
    const result = await torInvoke<TorRequestedBridges>('tor_request_bridges', {
      generation,
      throughTor,
    })
    if (this.operation !== operation || (this.generation ?? 0) !== generation)
      throw new Error('tor_cancelled')
    return result
  }

  async stop(restart: boolean) {
    const previous = this.stopping
    const send = () =>
      routeDeadline(torInvoke<TorStateSnapshot>('tor_stop', restart ? { restart } : undefined))
    const task = previous ? previous.then(send, send) : send()
    this.stopping = task
    try {
      const snap = await task
      if (snap && snap.status !== 'off') throw new Error('tor_stop')
      this.accept(snap)
      return snap
    } catch (error) {
      // Статус после отказа не даёт права включать direct: ещё нужна
      // подтверждённая политика окна. Обновляем только границу старых событий.
      const latest = await routeDeadline(torInvoke<TorStateSnapshot>('tor_status')).catch(
        () => undefined
      )
      this.accept(latest)
      throw error
    } finally {
      if (this.stopping === task) this.stopping = undefined
    }
  }

  async subscribe(
    state: (snap: TorStateSnapshot) => void,
    progress: (event: TorInstallProgress) => void
  ) {
    if (this.subscribed) return
    if (this.registering) return this.registering
    const register = async () => {
      for (let attempt = 0; ; attempt++) {
        let unlisten: (() => void) | undefined
        let active = false
        try {
          unlisten = await torListen<TorStateSnapshot>('tor:state', (snap) => {
            if (active) state(snap)
          })
          await torListen<TorInstallProgress>('tor:install-progress', (event) => {
            if (active) progress(event)
          })
          active = true
          this.subscribed = true
          this.registrationFailed = false
          return
        } catch (error) {
          unlisten?.()
          if (attempt >= 1) {
            this.registrationFailed = true
            throw error
          }
        }
      }
    }
    this.registering = register()
    try {
      await this.registering
    } finally {
      this.registering = undefined
    }
  }
}
