// Never serialize a source record. Storage, server replies and diagnostics can contain
// arbitrary text even when the TypeScript declaration says otherwise.
import type { SyncJournalReport } from '../services/matrix-service/sync-journal'
import type { RecentError } from '@/helpers/diagnostics/recent-errors'
import type { MainThreadStall } from '@/helpers/diagnostics/main-thread-stalls'

export function allowed(value: unknown, values: readonly string[]) {
  return values.find((item) => item === value) ?? 'unknown'
}

export function bucket(value: unknown, limits: number[]) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 'unknown'
  if (!value) return '0'
  const upper = limits.find((n) => value <= n)
  return upper === undefined ? '>' + limits[limits.length - 1] : '<=' + upper
}

export const count = (n: number) => bucket(n, [1, 3, 10, 30])
export const seconds = (n?: number) => bucket(n, [1, 5, 15, 30, 60, 300, 1800])
export const latency = (ms?: number) => bucket(ms, [250, 1000, 3000, 5000, 15000, 30000, 60000])
export function status(value: unknown) {
  if (value === 'network') return 'network'
  if (typeof value !== 'number' || !Number.isInteger(value)) return 'unknown'
  if ([400, 401, 403, 404, 408, 413, 429, 500, 502, 503, 504].includes(value)) return value
  return value >= 100 && value < 600 ? Math.floor(value / 100) + 'xx' : 'unknown'
}

export const syncState = (state: unknown) =>
  allowed(state, ['none', 'STOPPED', 'ERROR', 'CATCHUP', 'PREPARED', 'SYNCING', 'RECONNECTING'])
const kind = (value: unknown) => allowed(value, ['sync', 'pushrules', 'filter'])

export function failureSummary(detail: string | null) {
  if (!detail || typeof detail !== 'string') return undefined
  const tokens = detail
    .slice(0, 300)
    .split('|')[0]!
    .replace(/^Matrix /, '')
    .trim()
    .split(/\s+/)
  const field = (name: string) =>
    tokens.find((t) => t.startsWith(name + '='))?.slice(name.length + 1)
  const request = /^(\d{1,8})ms$/.exec(field('request') ?? '')
  return {
    stage: allowed(tokens[0], ['login', 'availability', 'register', 'init', 'sync']),
    reason: allowed(tokens[1], [
      'network',
      'timeout',
      'token',
      'server',
      'tor',
      'http',
      'dns',
      'tls',
    ]),
    phase: allowed(field('phase'), ['send', 'body', 'redirect', 'scope']),
    cause: allowed(field('cause'), [
      'dns',
      'tcp',
      'connect',
      'certificate',
      'tls',
      'refused',
      'reset',
      'aborted',
      'unreachable',
      'denied',
      'broken_pipe',
      'timeout',
      'dns_timeout',
      'tcp_timeout',
      'connect_timeout',
    ]),
    route: allowed(field('route'), ['direct', 'tor']),
    timer: allowed(field('timer'), ['login', 'request', 'sync']),
    requestMs: request ? latency(Number(request[1])) : undefined,
  }
}

export function syncSummary(data: SyncJournalReport) {
  const entries = Array.isArray(data.journal) ? data.journal.filter(Boolean) : []
  const replies = entries.filter((e) => e.ev === 'response')
  const errors = entries.filter((e) => e.ev === 'error')
  const parsed = entries.filter((e) => e.ev === 'processed')
  const last = replies[replies.length - 1]
  return {
    state: syncState(data.state),
    stateForS: seconds(data.stateForS),
    lastSyncAgoS: seconds(data.lastSyncAgoS),
    processingForS: seconds(data.processingForS),
    waiting: data.waiting && {
      kind: kind(data.waiting.kind),
      mode: allowed(data.waiting.mode, ['initial', 'catch-up', 'poll']),
      forS: seconds(data.waiting.forS),
    },
    recoveries: count(data.recoveries),
    watchdogAborts: count(errors.filter((e) => e.byWatchdog === true).length),
    lastRecovery: allowed(entries.filter((e) => e.ev === 'recovery').pop()?.reason, [
      'request-hung',
      'stuck',
    ]),
    requests: count(entries.filter((e) => e.ev === 'request').length),
    replies: count(replies.length),
    failures: count(errors.length),
    lastFailure: kind(errors[errors.length - 1]?.kind),
    lastResponse: last && {
      kind: kind(last.kind),
      status: status(last.status),
      ms: latency(last.ms),
      kb: bucket(last.kb, [10, 100, 1024, 10240]),
    },
    lastProcessingMs: latency(parsed[parsed.length - 1]?.ms),
    slowProcessing: count(parsed.filter((e) => e.ms >= 1000).length),
    httpErrors: count(replies.filter((e) => e.status >= 400).length),
    rateLimited: replies.some((e) => e.status === 429),
  }
}

export function errorSummary(errors: RecentError[]) {
  const groups = {
    timeout: /timeout|timed out|deadline/i,
    network: /network|fetch|offline|connect|dns/i,
    certificate: /tls|certificat/i,
    storage: /quota|indexeddb|storage/i,
    media: /media|codec|video|audio/i,
    script: /TypeError|SyntaxError|ReferenceError/i,
  }
  const categories = Object.entries(groups).map(([key, pattern]) => [
    key,
    count(errors.filter((e) => typeof e.message === 'string' && pattern.test(e.message)).length),
  ])
  return {
    entries: count(errors.length),
    repeated: errors.some((e) => e.count > 1),
    categories: Object.fromEntries(categories),
  }
}

export function stallSummary(stalls: MainThreadStall[]) {
  return {
    events: count(stalls.length),
    over5s: count(stalls.filter((s) => s.ms >= 5000).length),
    foreground: count(stalls.filter((s) => !s.hidden).length),
    tapShield: count(stalls.filter((s) => s.kind === 'tap-shield').length),
    longestMs: latency(Math.max(0, ...stalls.map((s) => s.ms))),
  }
}
