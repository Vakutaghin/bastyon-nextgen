/** Support report v2. Only fixed labels, booleans and coarse ranges cross this boundary. */
import { Capacitor } from '@capacitor/core'
import { CURRENT_APP_VERSION } from '@/helpers/changelog/changelog-loader'
import { unreachableForS } from '@/helpers/api/reachability'
import { connectionState } from '@/helpers/api/direct-nodes/connection-state'
import { isTauriEnv } from '@/helpers/api/request-tor'
import { recentErrors } from '@/helpers/diagnostics/recent-errors'
import { recentStalls } from '@/helpers/diagnostics/main-thread-stalls'
import { useTheme } from '@/composables/use-theme'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { useTorStore } from '@/stores/tor-store'
import { TOR_BRIDGE_KINDS } from '@/helpers/tor/tor-types'
import { syncJournal } from '../services/matrix-service/sync-journal'
import { useMessengerUiStore } from '../store/messenger-ui-store'
import {
  allowed,
  bucket,
  count,
  errorSummary,
  failureSummary,
  latency,
  seconds,
  stallSummary,
  status,
  syncState,
  syncSummary,
} from './support-report-summary'
import { useCallDiagnostics } from '../services/audio-call/diagnostics'
import { checkServices } from './support-report-probes'

export const SUPPORT_REPORT_KIND = 'bastyon-nextgen-support'

function platform() {
  if (isTauriEnv()) return 'desktop'
  const native = Capacitor.getPlatform()
  return native === 'android' || native === 'ios' ? native : 'web'
}

function environment() {
  // No high-entropy client hints, full UA, manufacturer, screen dimensions or locale.
  const ua = navigator.userAgent
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(ua)
      ? 'iOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'unknown'
  const engine = /Firefox\//.test(ua)
    ? 'Gecko'
    : /Chrom(e|ium)\//.test(ua)
      ? 'Chromium'
      : /AppleWebKit/.test(ua)
        ? 'WebKit'
        : 'unknown'
  const android = /Android (\d+)/.exec(ua)
  const chromium = /Chrom(?:e|ium)\/(\d+)/.exec(ua)
  return {
    os,
    engine,
    androidMajor: android ? bucket(Number(android[1]), [9, 12, 15]) : undefined,
    chromiumMajor: chromium ? bucket(Number(chromium[1]), [90, 110, 125, 140]) : undefined,
    layout: bucket(window.innerWidth, [360, 480, 768, 1024]),
    orientation: window.innerWidth > window.innerHeight ? 'landscape' : 'portrait',
    touch: navigator.maxTouchPoints > 0,
    standalone: window.matchMedia?.('(display-mode: standalone)').matches === true,
    secureContext: window.isSecureContext === true,
  }
}

function capabilities() {
  return {
    indexedDb: typeof indexedDB !== 'undefined',
    crypto: !!globalThis.crypto?.subtle,
    webSocket: typeof WebSocket !== 'undefined',
    rtc: typeof RTCPeerConnection !== 'undefined',
    mediaDevices: !!navigator.mediaDevices?.getUserMedia,
    mediaRecorder: typeof MediaRecorder !== 'undefined',
    mediaSource: typeof MediaSource !== 'undefined',
    webAudio: typeof AudioContext !== 'undefined',
    serviceWorker: 'serviceWorker' in navigator,
    push: 'PushManager' in window,
    notifications: typeof Notification !== 'undefined',
    webShare: typeof navigator.share === 'function',
    visualViewport: !!window.visualViewport,
    resizeObserver: typeof ResizeObserver !== 'undefined',
    filePicker: 'showOpenFilePicker' in window,
  }
}

async function storage() {
  try {
    const { usage, quota } = await navigator.storage.estimate()
    const persisted = await navigator.storage.persisted?.().catch(() => undefined)
    return {
      usedPercent:
        usage !== undefined && quota
          ? bucket((100 * usage) / quota, [25, 75, 90, 95, 100])
          : 'unknown',
      persisted: typeof persisted === 'boolean' ? persisted : undefined,
    }
  } catch {
    return undefined
  }
}

function torState() {
  const tor = useTorStore()
  if (!tor.available) return { status: 'unavailable' }
  if (!tor.enabled && !tor.routePending) return { status: 'off' }
  return {
    status: allowed(tor.status, [
      'off',
      'installing',
      'starting',
      'bootstrapping',
      'ready',
      'failed',
    ]),
    pending: tor.routePending === true,
    ready: tor.isReady === true,
    problem: allowed(tor.routeProblem, ['storage', 'window', 'module']),
    progressPct: bucket(tor.bootstrapPct, [10, 25, 50, 75, 95, 99, 100]),
    bridges: allowed(tor.bridgeKind, TOR_BRIDGE_KINDS),
    transport: allowed(tor.activeTransport, [
      'direct',
      'obfs4',
      'webtunnel',
      'snowflake',
      'meek',
      'meek_lite',
      'custom',
      'vanilla',
    ]),
    attempts: count(tor.attempt),
    stalled: tor.stalled === true,
    findingBridges: tor.fetchingBridges === true || tor.requestingBridges === true,
    failure: allowed(tor.errorCode, [
      'all_methods_failed',
      'no_valid_bridges',
      'process_exited',
      'local_transport',
    ]),
  }
}

export async function collectSupportReport(now = new Date(), probeSignal?: AbortSignal) {
  const prefs = useAppPreferencesStore()
  const chat = useMessengerUiStore()
  const net = (
    navigator as Navigator & { connection?: { effectiveType?: string; saveData?: boolean } }
  ).connection
  // Snapshot the problem before any optional checks can change the selected route.
  const snapshot = {
    report: SUPPORT_REPORT_KIND,
    schema: 2,
    app: {
      version: CURRENT_APP_VERSION,
      build: import.meta.env.PROD ? 'production' : 'development',
      platform: platform(),
      uptimeS: seconds(performance.now() / 1000),
    },
    system: environment(),
    capabilities: capabilities(),
    settings: {
      theme: allowed(useTheme().mode.value, ['light', 'dark', 'auto', 'system']),
      scalePct: bucket(prefs.uiScale, [90, 100, 125, 150]),
      animations: prefs.animations === true,
      chatButton: prefs.chatButton === true,
    },
    network: {
      online: navigator.onLine === true,
      connection: allowed(net?.effectiveType, ['slow-2g', '2g', '3g', '4g']),
      saveData: net?.saveData === true,
      unreachableForS: seconds(unreachableForS(now.getTime())),
      mode: allowed(connectionState.mode, ['auto', 'direct', 'proxy']),
      route: allowed(connectionState.route, ['direct', 'proxy']),
      reason: allowed(connectionState.reason, [
        'proxySlow',
        'proxyFailed',
        'recovered',
        'unreachable',
      ]),
      probes: count(connectionState.probes),
      answered: count(connectionState.answered),
      firstMs: latency(connectionState.firstMs ?? undefined),
      nodes: count(connectionState.nodes),
      selecting: connectionState.selecting === true,
      selectFailed: connectionState.selectFailed === true,
      wss: allowed(connectionState.wss, [
        'closed',
        'connecting',
        'open',
        'subscribing',
        'registered',
      ]),
      matrixLogin: status(connectionState.matrixLogin),
      matrixMedia: status(connectionState.matrixMedia),
      chatSync: syncState(chat.syncState),
      chatFailure: failureSummary(chat.syncErrorDetail),
      tor: torState(),
    },
    audioCall: useCallDiagnostics().report(),
    errors: errorSummary(recentErrors()),
    stalls: stallSummary(recentStalls(now.getTime())),
    chatSync: syncSummary(syncJournal.report(now.getTime())),
  }
  const [storageInfo, checks] = await Promise.all([
    storage(),
    probeSignal ? checkServices(probeSignal) : undefined,
  ])
  return { ...snapshot, storage: storageInfo, checks }
}

export type SupportReportData = Awaited<ReturnType<typeof collectSupportReport>>
export function reportJson(data: SupportReportData): string {
  return JSON.stringify(data, null, 2)
}
