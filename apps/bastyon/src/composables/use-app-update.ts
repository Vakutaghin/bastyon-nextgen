/**
 * Проверка обновлений через релизы GitHub.
 *
 * О новой версии приложение узнаёт из API релизов. «Обновить» ставит её само:
 * на компьютере — helpers/updates/install-update (подписанный latest.json
 * релиза), на Android — helpers/updates/android-update (APK релиза, его
 * SHA-256 и подпись, ставит системный установщик). Где не вышло — страница
 * релиза с установщиками.
 *
 * Проверка — при каждом запуске приложения, а не при возврате из фона: окно
 * про новую версию появляется, пока её не поставят или не отметят «Пропустить
 * эту версию».
 *
 * Состояние модульное, а не на вызов: одно и то же нужно модалке и кнопке
 * «Проверить обновления» в диагностике — иначе они проверяли бы по отдельности.
 *
 * Запрос идёт через `appFetch`: при включённом Tor он уходит в Tor, а не
 * напрямую на api.github.com (V20, fail-closed).
 */

import { computed, ref } from 'vue'
import { checkRoute, routeSignal } from '@/helpers/tor/route-lifetime'
import { appFetch } from '@/helpers/api/fetch-strategies'
import { CURRENT_APP_VERSION } from '@/helpers/changelog/changelog-loader'
import { openExternal } from '@/helpers/common/open-external'
import {
  LATEST_RELEASE_URL,
  isUpdateAvailable,
  parseLatestRelease,
  type LatestRelease,
} from '@/helpers/updates/github-release'
import { isCapacitor, isTauri } from '@/helpers/common/runtime-environment'
import type { InstallProgress } from '@/helpers/updates/install-update'
import {
  installAndroidUpdate,
  isAndroidUpdaterAvailable,
  type AndroidInstallResult,
} from '@/helpers/updates/android-update'
import { settingsAPI } from '@/db/apis/settings-api'
import { logger } from '@/services/logger'
import { isOfflineNow } from '@nextgen/pocketnet/network'

const log = logger.scope('[update]')

const SETTING_KEY_SKIPPED_VERSION = 'bastyonUpdateSkippedVersion'

/** Проверка не должна висеть вечно, если сеть молчит. */
const REQUEST_TIMEOUT_MS = 10_000

const available = ref<LatestRelease | null>(null)
let manifestRoute: AbortSignal | undefined
const checking = ref(false)
const failed = ref(false)
/** Проверка уже отработала хотя бы раз за этот запуск — чтобы не врать «всё актуально» до неё. */
const checked = ref(false)
const skippedVersion = ref<string | null>(null)
/** Закрытие модалки действует до перезапуска; «пропустить версию» — навсегда. */
const dismissedForSession = ref(false)
/** Проверка кнопкой у номера версии: найденное предлагается, даже если эту версию пропускали. */
const offerSkipped = ref(false)

let inflight: Promise<LatestRelease | null> | null = null
/** Проверка при запуске уже была: модалку монтируют заново — второй раз не спрашиваем. */
let launchChecked = false

/**
 * Автопроверка — только в упакованной сборке. В браузере «скачайте новую
 * версию» бессмысленно: там открыт уже развёрнутый билд, обновление = перезагрузка.
 */
export function supportsUpdateCheck(): boolean {
  return isTauri() || isCapacitor()
}

async function readSkippedVersion(): Promise<string | null> {
  try {
    const stored = await settingsAPI.get(SETTING_KEY_SKIPPED_VERSION)
    return typeof stored === 'string' ? stored : null
  } catch (e) {
    log.debug('failed to read skipped version', e)
    return null
  }
}

async function fetchLatestRelease(): Promise<LatestRelease | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await appFetch(LATEST_RELEASE_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      credentials: 'omit',
      signal: controller.signal,
    })
    if (!res.ok) {
      log.debug('github answered', res.status)
      return null
    }
    return parseLatestRelease(await res.json())
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Спрашивает GitHub о последнем релизе и обновляет состояние.
 *
 * Ошибка сети — не повод шуметь: `failed` поднимается для ручной проверки
 * (там пользователь ждёт ответа), а автопроверка просто молчит до следующего раза.
 */
export async function checkForUpdate(): Promise<LatestRelease | null> {
  if (inflight) return inflight

  checking.value = true
  failed.value = false

  inflight = (async () => {
    try {
      const signal = routeSignal()
      const release = await fetchLatestRelease()
      checkRoute(signal)
      manifestRoute = signal
      if (!release) {
        failed.value = true
        return null
      }
      available.value = isUpdateAvailable(release, CURRENT_APP_VERSION) ? release : null
      return available.value
    } catch {
      failed.value = true
      log.debug('check failed')
      return null
    } finally {
      checked.value = true
      checking.value = false
      inflight = null
    }
  })()

  return inflight
}

/**
 * Проверка при запуске: раз за запуск, не в браузере и не в dev. Возврат из
 * фона на телефоне — не запуск: страница та же, и сюда он не приходит.
 */
export async function maybeCheckForUpdate(): Promise<void> {
  if (!supportsUpdateCheck()) return
  if (import.meta.env.DEV) return
  if (launchChecked) return
  launchChecked = true

  // Запуск без сети: проверим, когда она появится, а не упадём один раз до
  // следующего запуска (запрос к GitHub без сети только ждёт таймаут).
  if (isOfflineNow()) {
    window.addEventListener('online', () => void runLaunchCheck(), { once: true })
    return
  }
  await runLaunchCheck()
}

async function runLaunchCheck(): Promise<void> {
  skippedVersion.value = await readSkippedVersion()
  await checkForUpdate()
}

/**
 * Ручная проверка: без троттлинга и вне зависимости от платформы.
 *
 * С `offerSkipped` найденная версия предлагается, даже если её пропускали.
 * Так проверяет кнопка у номера версии: ответ, кроме окна, там показать негде,
 * а диагностика пишет его строкой и пропуск уважает.
 */
export async function checkForUpdateNow(
  options: { offerSkipped?: boolean } = {}
): Promise<LatestRelease | null> {
  skippedVersion.value = await readSkippedVersion()
  dismissedForSession.value = false
  if (options.offerSkipped) offerSkipped.value = true
  return checkForUpdate()
}

/** Закрыть предложение до следующего запуска. */
export function dismissUpdate(): void {
  dismissedForSession.value = true
}

/** Больше не предлагать именно эту версию. */
export async function skipAvailableVersion(): Promise<void> {
  const version = available.value?.version
  dismissedForSession.value = true
  offerSkipped.value = false
  if (!version) return
  skippedVersion.value = version
  try {
    await settingsAPI.set(SETTING_KEY_SKIPPED_VERSION, version)
  } catch (e) {
    log.debug('failed to persist skipped version', e)
  }
}

/**
 * Закрыть окно: с галкой «Пропустить эту версию» — больше о ней не напоминать,
 * без неё — напомнить при следующем запуске. Галку сняли у версии, которую
 * пропускали раньше (окно открыли кнопкой у номера версии), — снова напоминать.
 */
export async function closeUpdatePrompt(skip: boolean): Promise<void> {
  if (skip) return skipAvailableVersion()
  dismissUpdate()
  const version = available.value?.version
  if (!version || version !== skippedVersion.value) return
  skippedVersion.value = null
  offerSkipped.value = false
  try {
    await settingsAPI.remove(SETTING_KEY_SKIPPED_VERSION)
  } catch (e) {
    log.debug('failed to clear skipped version', e)
  }
}

/** Открыть страницу релиза в системном браузере. */
export async function openReleasePage(): Promise<boolean> {
  const release = available.value
  if (!release) return false
  return openExternal(release.pageUrl)
}

/**
 * Компьютер ставит обновление сам (install-update), Android — тоже, если в
 * релизе есть APK с хешем (android-update). В браузере — страница релиза.
 */
export function supportsInAppInstall(): boolean {
  return isTauri() || (isAndroidUpdaterAvailable() && !!available.value?.androidApk)
}

const installing = ref(false)
const installProgress = ref<InstallProgress | null>(null)
/** Поставить само не вышло — модалка предлагает страницу релиза. */
const installFailed = ref(false)
/**
 * Android: установщик закрыли, не обновив, или не дали разрешение ставить
 * обновления. Не провал — «Обновить» можно нажать ещё раз.
 */
const installNotice = ref<AndroidInstallResult | null>(null)

/**
 * Скачать, поставить и перезапуститься. `false` — не поставили: на Android
 * установщик закрыли или не дали разрешение (`installNotice`, можно ещё раз);
 * иначе не вышло совсем (нет сборки для этой системы, сеть, Tor не готов, нет
 * прав на папку приложения, не сошёлся хеш или подпись APK) — тогда остаётся
 * ручная установка со страницы релиза.
 */
export async function installAvailableUpdate(): Promise<boolean> {
  if (installing.value) return false
  installing.value = true
  installFailed.value = false
  installNotice.value = null
  installProgress.value = null
  const onProgress = (progress: InstallProgress): void => {
    installProgress.value = progress
  }
  try {
    if (isTauri()) {
      const { installUpdate } = await import('@/helpers/updates/install-update')
      const result = await installUpdate(onProgress)
      if (result === 'restarting') return true
      log.warn('no update for this system in latest.json')
    } else {
      const apk = available.value?.androidApk
      if (apk && isAndroidUpdaterAvailable()) {
        const signal = routeSignal()
        if (manifestRoute !== signal) {
          const fresh = (await fetchLatestRelease())?.androidApk
          checkRoute(signal)
          if (
            !fresh ||
            fresh.url !== apk.url ||
            fresh.size !== apk.size ||
            fresh.sha256 !== apk.sha256
          )
            throw new Error('update_manifest_changed')
        }
        // Вернулись — значит, новую версию не поставили: при успехе
        // установщик завершает этот процесс.
        installNotice.value = await installAndroidUpdate(apk, onProgress)
        installProgress.value = null
        return false
      }
      log.warn('no apk with a hash in the release')
    }
  } catch {
    log.warn('in-app update failed')
  } finally {
    installing.value = false
  }
  installFailed.value = true
  installProgress.value = null
  return false
}

/** Сброс модульного состояния — только для тестов. */
export function resetAppUpdateForTests(): void {
  available.value = null
  checking.value = false
  failed.value = false
  checked.value = false
  skippedVersion.value = null
  dismissedForSession.value = false
  offerSkipped.value = false
  installing.value = false
  installProgress.value = null
  installFailed.value = false
  installNotice.value = null
  inflight = null
  launchChecked = false
}

export function useAppUpdate() {
  /** Найдена новая версия, о которой стоит говорить: её не пропускали или спросили о ней сами. */
  const hasUpdate = computed(
    () =>
      available.value !== null &&
      (offerSkipped.value || available.value.version !== skippedVersion.value)
  )
  const shouldPrompt = computed(() => hasUpdate.value && !dismissedForSession.value)

  return {
    available,
    hasUpdate,
    checking,
    failed,
    checked,
    shouldPrompt,
    currentVersion: CURRENT_APP_VERSION,
    check: checkForUpdateNow,
    maybeCheck: maybeCheckForUpdate,
    dismiss: dismissUpdate,
    skip: skipAvailableVersion,
    close: closeUpdatePrompt,
    /** Эту версию уже пропускали — галка «Пропустить» в окне сразу стоит. */
    skipped: computed(() => !!available.value && available.value.version === skippedVersion.value),
    openReleasePage,
    /** Ставит само: компьютер — и Android, если в релизе есть APK с хешем. */
    canInstall: computed(() => supportsInAppInstall()),
    /** Android ставит через системный установщик — с подтверждением человека. */
    installsWithConfirmation: !isTauri(),
    installing,
    installProgress,
    installFailed,
    installNotice,
    install: installAvailableUpdate,
  }
}
