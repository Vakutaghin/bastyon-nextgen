import { marketFetch } from '../runtime/context'
import { onScopeDispose, computed, reactive, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useMarketI18n as useI18n } from '../i18n'
import {
  botAccountName,
  createNotifyService,
  NOTIFY_CHANNELS,
  NotifyError,
  type NotifyChannel,
  type NotifyService,
  type NotifySubscription,
} from '../api/notify'
import { extensions } from '../config/extensions'
import type { ConnectMode } from '../contracts'
import type { BarteronHost } from '../contracts'
import { useNotifyPrefsStore } from '../stores/notify-prefs'
import { useSessionStore } from '../stores/session'

const services = new WeakMap<BarteronHost, NotifyService>()

/** p2p.back for the connected host; the mock keeps subscriptions in memory and never goes out. */
export function notifyServiceFor(sdk: BarteronHost, mode: ConnectMode | null): NotifyService {
  const cached = services.get(sdk)
  if (cached) return cached
  let service: NotifyService
  if (extensions.services && mode === 'mock') {
    service = extensions.services.notify()
  } else {
    service = createNotifyService({
      sign: () => sdk.sign('auth'),
      fetch: marketFetch(),
    })
  }
  services.set(sdk, service)
  return service
}

const canSign = (sdk: BarteronHost) =>
  sdk.permissions.check({ permission: 'sign' }).catch(() => false)

/**
 * «Кто-то начал с вами диалог» to the other members' Telegram and VK, after a
 * chat opened (old `sendNotifications(members, 'dialog')`). Quiet: without
 * the `sign` permission or when p2p.back is down, nothing happens.
 */
export function useDialogNotifier() {
  const session = useSessionStore()
  // Made now, not at the first chat: the mock's state is there for e2e from the start.
  if (session.sdk) notifyServiceFor(session.sdk, session.mode)
  return (members: readonly string[]) => {
    const sdk = session.sdk
    if (!sdk || session.appinfo?.confirmEachSignature) return
    const service = notifyServiceFor(sdk, session.mode)
    void (async () => {
      if (!(await canSign(sdk))) return
      const results = await Promise.allSettled(
        members.filter((m) => m && m !== session.address).map((m) => service.send(m, 'dialog'))
      )
      for (const r of results)
        if (r.status === 'rejected') console.error('[barteron] notify:', r.reason)
    })()
  }
}

/**
 * p2p.back takes only signed requests: is `sign` granted. `null` while asking
 * the host. One check for the whole «Уведомления» screen.
 */
export function useSignPermission() {
  const session = useSessionStore()
  const granted = ref<boolean | null>(null)
  async function check() {
    const sdk = session.sdk
    granted.value = session.appinfo?.confirmEachSignature ? true : sdk ? await canSign(sdk) : false
  }
  async function request() {
    await session.sdk?.permissions.request(['sign']).catch(() => undefined)
    await check()
  }
  watch(() => session.sdk, check, { immediate: true })
  return { granted, request }
}

export type BotState =
  | 'idle'
  | 'manual'
  /** The host has not given `sign`: p2p.back needs a signature. */
  | 'permission'
  | 'loading'
  | 'connected'
  | 'disconnected'
  | 'error'

export type TestState = { kind: 'idle' | 'sending' | 'sent' } | { kind: 'failed'; reason: string }

/**
 * One bot card on «Уведомления»: its subscription, connecting by the account
 * name, a test message and disconnecting. States follow the old
 * notifications banner.
 */
export function useBotChannel(channel: NotifyChannel, signing: MaybeRefOrGetter<boolean | null>) {
  const { t, locale } = useI18n()
  const session = useSessionStore()
  const prefs = useNotifyPrefsStore()
  let epoch = 0
  onScopeDispose(() => {
    epoch++
  })
  const state = ref<BotState>('idle')
  const subscription = ref<NotifySubscription | null>(null)
  const error = ref('')
  const input = ref('')
  /** «Укажите username»: shown after a try with an empty field. */
  const inputError = ref('')
  const busy = ref(false)
  const test = ref<TestState>({ kind: 'idle' })
  /** The user opened the bot: step 1 is ticked. */
  const botOpened = ref(false)

  const service = computed(() => (session.sdk ? notifyServiceFor(session.sdk, session.mode) : null))

  /** The service's own words; «нет связи» instead of the browser's «Failed to fetch». */
  const reason = (e: unknown) =>
    e instanceof NotifyError && e.offline
      ? t('notify.offline')
      : e instanceof Error
        ? e.message
        : String(e)

  function fail(e: unknown) {
    console.error(`[barteron] ${channel} notifications:`, e)
    error.value = reason(e)
    state.value = 'error'
  }

  async function load() {
    const visit = epoch
    const me = session.address
    if (!me || !service.value || state.value === 'loading') return
    const allowed = toValue(signing)
    if (!allowed) {
      state.value = allowed === false ? 'permission' : 'idle'
      return
    }
    state.value = 'loading'
    try {
      const found = await service.value.get(channel, me)
      if (visit !== epoch) return
      subscription.value = found?.enabled ? found : null
      state.value = subscription.value ? 'connected' : 'disconnected'
      prefs.setConnected(channel, !!subscription.value)
    } catch (e) {
      if (visit === epoch) fail(e)
    }
  }

  async function connect() {
    const visit = epoch
    const me = session.address
    const name = botAccountName(channel, input.value)
    inputError.value = name ? '' : t(`notify.${channel}.nameMissing`)
    if (!name || !me || !service.value || busy.value) return
    busy.value = true
    try {
      await service.value.connect(channel, { address: me, name, locale: locale.value })
      if (visit !== epoch) return
      subscription.value = { channel, enabled: true, name }
      state.value = 'connected'
      test.value = { kind: 'idle' }
      input.value = ''
      prefs.setConnected(channel, true)
    } catch (e) {
      if (visit === epoch) fail(e)
    } finally {
      if (visit === epoch) busy.value = false
    }
  }

  async function disconnect() {
    const visit = epoch
    const me = session.address
    if (!me || !service.value || busy.value) return
    busy.value = true
    try {
      await service.value.disconnect(channel, me)
      if (visit !== epoch) return
      subscription.value = null
      state.value = 'disconnected'
      test.value = { kind: 'idle' }
      prefs.setConnected(channel, false)
    } catch (e) {
      if (visit === epoch) fail(e)
    } finally {
      if (visit === epoch) busy.value = false
    }
  }

  async function sendTest() {
    const visit = epoch
    const me = session.address
    if (!me || !service.value || test.value.kind === 'sending') return
    test.value = { kind: 'sending' }
    try {
      const result = (await service.value.send(me, 'test', [channel]))[channel]
      if (visit !== epoch) return
      if (result?.status === 'sent') test.value = { kind: 'sent' }
      else
        test.value = {
          kind: 'failed',
          reason:
            result?.status === 'error' && result.message
              ? result.message
              : t(`notify.testReason.${result?.status ?? 'not_found'}`),
        }
    } catch (e) {
      if (visit === epoch) test.value = { kind: 'failed', reason: reason(e) }
    }
  }

  watch(
    () => [session.address, session.sdk, toValue(signing)] as const,
    () => {
      epoch++
      busy.value = false
      state.value = 'idle'
      subscription.value = null
      test.value = { kind: 'idle' }
      input.value = ''
      error.value = ''
      botOpened.value = false
      if (session.appinfo?.confirmEachSignature) state.value = 'manual'
      else void load()
    },
    { immediate: true }
  )

  return reactive({
    channel,
    state,
    subscription,
    error,
    input,
    inputError,
    busy,
    test,
    botOpened,
    load,
    connect,
    disconnect,
    sendTest,
  })
}

export { NOTIFY_CHANNELS }
