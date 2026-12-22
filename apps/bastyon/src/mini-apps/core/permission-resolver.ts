/**
 * Permission resolver — стейт-машина запроса разрешений.
 *
 * Legacy эквивалент — `requestPermissions` / `requestPermissionForm` /
 * `checkPermission` ([index.js:1717-1961](../../../../___original-repos/pocketnet.gui/js/lib/apps/index.js#L1717-L1961)).
 *
 * Алгоритм `request(appId, permission)`:
 * ```
 *  1. Уже granted (включая session) → 'granted'
 *  2. Уже denied (если не uniq) → 'denied'
 *  3. Иначе — определяем policy:
 *     a) meta.uniq → всегда показать prompt, ничего не сохранять
 *     b) meta.auto → grant без prompt'а, source='auto'
 *     c) meta.ensure(app) — если резолвится true → grant без prompt'а, source='ensure'
 *     d) Иначе — вызвать promptUser(); persist результат
 *  4. Если meta.session → state='session' (не персистится)
 * ```
 *
 * Resolver НЕ знает про UI — `promptUser` инжектится снаружи (этап 7).
 */

import { useTorStore } from '@/stores/tor-store'
import { logger } from '@/services/logger'
import type { InstalledApp } from '../types/app'
import { PERMISSIONS, type PermissionId } from '../types/permissions'
import {
  appOrigins,
  canonicalMarket,
  type PermissionMode,
  usePermissionsStore,
  type GrantSource,
  type GrantState,
} from '../store/permissions-store'

const log = logger.scope('[mini-apps:perm-resolver]')

/**
 * Приложения, для которых прямо сейчас открыт prompt-модал (P2-12). Пока он
 * открыт, повторные prompt-запросы того же приложения отклоняются ЭФЕМЕРНО —
 * вредоносный iframe не может навалить стек consent-модалок (в т.ч. uniq
 * sign/payment). Module-scope: один пользователь = один набор модалок.
 */
const promptsInFlight = new Set<string>()

export interface PromptContext {
  readonly app: InstalledApp
  readonly permission: PermissionId
  /** Произвольные данные от вызывающего action'а (например для `sign` — подписываемая строка). */
  readonly extra?: unknown
  /**
   * Отменяется, когда запрос миниаппы уже завершён (таймаут RPC, закрытие
   * iframe). UI обязан закрыть свою модалку по этому сигналу — иначе
   * пользователь отвечает на вопрос, ответ на который уже никому не нужен (V23).
   */
  readonly signal?: AbortSignal
}

export type PromptResult = 'granted' | 'denied'

export interface ResolveOptions {
  /** UI-функция показа диалога. Обязательна, если нет других путей grant'а. */
  promptUser: (ctx: PromptContext) => Promise<PromptResult>
  /**
   * Реализация `ensure` для конкретных permission'ов (см. `notifications` в legacy —
   * проверяет, есть ли уже токен на сервере Firebase).
   */
  ensureRunner?: (permission: PermissionId, app: InstalledApp) => Promise<boolean>
}

export class PermissionResolver {
  constructor(private readonly opts: ResolveOptions) {}

  /**
   * Запрашивает permission. Возвращает финальное состояние.
   * `'denied'` означает что приложение **не должно** выполнять защищённое действие.
   */
  async request(
    app: InstalledApp,
    permission: PermissionId,
    extra?: unknown,
    signal?: AbortSignal,
    mode: PermissionMode = 'iframe'
  ): Promise<PromptResult> {
    if (signal?.aborted || (mode === 'embedded' && !canonicalMarket(app))) return 'denied'
    if (permission === 'geolocation' && useTorStore().wantsTor) return 'denied'
    if (!canonicalMarket(app)) return this.resolve(app, permission, extra, signal, mode)
    const store = usePermissionsStore()
    const pending = new AbortController()
    const cancel = () => pending.abort()
    signal?.addEventListener('abort', cancel, { once: true })
    const stop = store.$onAction(({ name, args }) => {
      if (
        name === 'syncMarketPermissions' ||
        (args[0] === app.manifest.id &&
          (name === 'revokeAll' || (name === 'revoke' && args[1] === permission)))
      )
        cancel()
    }, true)
    try {
      return await this.resolve(app, permission, extra, pending.signal, mode)
    } finally {
      stop()
      signal?.removeEventListener('abort', cancel)
    }
  }

  private async resolve(
    app: InstalledApp,
    permission: PermissionId,
    extra: unknown,
    signal: AbortSignal | undefined,
    mode: PermissionMode
  ): Promise<PromptResult> {
    const meta = PERMISSIONS[permission]
    if (!meta) {
      log.warn('unknown permission', permission)
      return 'denied'
    }

    const store = usePermissionsStore()

    // uniq-permissions (sign, payment) — никогда не используем сохранённое состояние
    if (!meta.uniq) {
      // stateForApp, а не stateOf: грант, выданный другому origin с тем же
      // manifest.id, не наследуется (V24) — будет обычный prompt.
      const current = store.grantForApp(app, permission, mode)?.state
      if (current === 'granted' || current === 'session') return 'granted'
      if (current === 'denied') return 'denied'
    }

    // Policy: auto / ensure / prompt
    let result: PromptResult
    let source: GrantSource

    if (meta.auto) {
      result = 'granted'
      source = 'auto'
    } else {
      // ensure (если поддержан) может выдать grant без prompt'а.
      let ensured = false
      if (typeof this.opts.ensureRunner === 'function') {
        try {
          ensured = await this.opts.ensureRunner(permission, app)
        } catch (e) {
          log.warn('ensureRunner threw', e)
          ensured = false
        }
      }

      if (ensured) {
        result = 'granted'
        source = 'ensure'
      } else {
        // Prompt-путь. Троттл + отмена по abort (P2-12): пока для приложения
        // открыт один prompt — лишние отклоняются эфемерно (без persist), а
        // отмена iframe (signal) закрывает ожидание.
        const appId = app.manifest.id
        if (signal?.aborted || promptsInFlight.has(appId)) {
          log.warn('prompt throttled/aborted', appId, permission)
          return 'denied'
        }
        promptsInFlight.add(appId)
        let outcome: { result: PromptResult; aborted: boolean }
        try {
          outcome = await this.promptWithAbort(app, permission, extra, signal)
        } finally {
          promptsInFlight.delete(appId)
        }
        result = outcome.result
        // V23: запрос миниаппы отвалился по таймауту (или iframe закрыли) —
        // это НЕ ответ пользователя. Не персистим, иначе «Разрешить», нажатое
        // на 35-й секунде, превращалось в вечный отказ без единого prompt'а.
        if (outcome.aborted) {
          log.debug('prompt aborted — not persisting', appId, permission)
          return 'denied'
        }
        source = 'user'
      }
    }

    if (signal?.aborted) return 'denied'
    // uniq → не сохраняем
    if (meta.uniq) {
      log.debug('uniq permission result (ephemeral)', app.manifest.id, permission, result)
      return result
    }

    const state: GrantState = result === 'granted' && meta.session ? 'session' : result
    await store.set(
      app.manifest.id,
      permission,
      state,
      source,
      appOrigins(app)[0],
      canonicalMarket(app) ? mode : undefined
    )
    return signal?.aborted ? 'denied' : result
  }

  /**
   * Показывает prompt, но проигрывает гонку с `signal.abort` — если iframe
   * закрыли/уничтожили во время ожидания, резолвим 'denied' (P2-12). Флаг
   * `aborted` отличает «пользователь отказал» от «мы перестали ждать» (V23):
   * второе не сохраняется в журнал.
   */
  private promptWithAbort(
    app: InstalledApp,
    permission: PermissionId,
    extra: unknown,
    signal?: AbortSignal
  ): Promise<{ result: PromptResult; aborted: boolean }> {
    const prompt = this.opts.promptUser({ app, permission, extra, signal })
    if (!signal) return prompt.then((result) => ({ result, aborted: false }))
    return new Promise((resolve) => {
      let settled = false
      const done = (result: PromptResult, aborted: boolean) => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', onAbort)
        resolve({ result, aborted })
      }
      const onAbort = () => done('denied', true)
      signal.addEventListener('abort', onAbort, { once: true })
      prompt.then((r) => done(r, false)).catch(() => done('denied', false))
    })
  }

  /**
   * Проверяет наличие granted-разрешения **без** запроса. Используется в hot-path action handlers
   * для быстрого ответа когда разрешение уже есть.
   */
  check(app: InstalledApp, permission: PermissionId, mode: PermissionMode = 'iframe'): boolean {
    const store = usePermissionsStore()
    if (permission === 'geolocation' && useTorStore().wantsTor) return false
    const state = store.grantForApp(app, permission, mode)?.state
    return state === 'granted' || state === 'session'
  }
}
