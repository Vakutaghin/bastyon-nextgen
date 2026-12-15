import { computed, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { installProgressText } from '@/helpers/common/install-progress'
import { useTorStore, type TorBridgeKind } from '@/stores/tor-store'
import { countryDisplayName, torTransportLabel } from '@/helpers/tor/tor-transport-label'
import {
  connectionRoute,
  directAvailable,
  type ConnectionMode,
} from '@/helpers/api/direct-nodes/connection-route'
import { CONNECTION_MODES, useConnectionMode } from '@/composables/use-connection-mode'
import type { DialogOptions } from '@/services/dialog-types'
export function useTorControls(
  info: (options: DialogOptions) => void,
  ask: (options: DialogOptions) => void
) {
  const TOR_CONSENT_KEY = 'tor:seen-consent:v2'

  /** Образцы строк — как их выдают @GetBridgesBot и bridges.torproject.org. */
  const CUSTOM_PLACEHOLDER = [
    'webtunnel [2001:db8::1]:443 FINGERPRINT url=https://… ver=0.0.3',
    'obfs4 203.0.113.5:443 FINGERPRINT cert=… iat-mode=0',
  ].join('\n')

  const { t, locale } = useI18n()

  const tor = useTorStore()
  const {
    available,
    builtin,
    enabled,
    status,
    bootstrapPct,
    message,
    install,
    useBridges,
    bridgeKind,
    customBridges,
    activeTransport,
    attempt,
    country,
    stalled,
    fetchingBridges,
    errorCode,
    rejectedBridges,
  } = storeToRefs(tor)

  const visible = ref(false)

  /** Ноды напрямую — только в приложениях; в браузере блока нет. */
  const direct = directAvailable()
  const { state: net, torOn, status: netStatus, setConnectionMode } = useConnectionMode()
  const modeOptions = computed(() =>
    CONNECTION_MODES.map((mode) => ({ value: mode, label: t(`settings.network.mode.${mode}`) }))
  )

  function onSelectMode(value: string | number): void {
    setConnectionMode(value as ConnectionMode)
  }

  // Меню открыли — статус должен быть про текущий маршрут, а не «Проверка…».
  watch(visible, (open) => {
    if (open && direct) void connectionRoute().catch(() => {})
  })

  const localUseBridges = ref(useBridges.value)
  const localKind = ref<TorBridgeKind>(bridgeKind.value)
  const localCustom = ref(customBridges.value)
  const dirty = ref(false)
  const requesting = ref(false)
  const requestNote = ref<string | null>(null)

  onMounted(() => {
    tor.hydrate().catch(() => {})
  })

  watch(useBridges, (v) => {
    if (!dirty.value) localUseBridges.value = v
  })
  watch(bridgeKind, (v) => {
    if (!dirty.value) localKind.value = v
  })
  watch(customBridges, (v) => {
    if (!dirty.value) localCustom.value = v
  })

  const variant = computed<'off' | 'busy' | 'ready' | 'failed'>(() => {
    if (status.value === 'ready') return 'ready'
    if (status.value === 'failed') return 'failed'
    if (
      status.value === 'starting' ||
      status.value === 'bootstrapping' ||
      status.value === 'installing'
    ) {
      return 'busy'
    }
    return 'off'
  })

  /** Чем идёт подключение, для строки статуса; `null` — без мостов. */
  const via = computed<string | null>(() => {
    const label = torTransportLabel(activeTransport.value)
    if (!label) return null
    if (label.kind === 'brand') return label.name
    return label.kind === 'custom' ? t('header.torViaCustom') : t('header.torViaVanilla')
  })

  const countryLine = computed<string | null>(() => {
    if (!country.value || bridgeKind.value !== 'auto') return null
    if (status.value === 'off' || status.value === 'installing') return null
    return t('header.torCountry', { country: countryDisplayName(country.value, locale.value) })
  })

  const failedLine = computed<string>(() => {
    if (errorCode.value === 'all_methods_failed') return t('header.torErrorAllFailed')
    if (errorCode.value === 'no_valid_bridges') return t('header.torErrorNoBridges')
    return message.value
      ? t('header.torStatusError', { message: message.value })
      : t('header.torError')
  })

  const bootstrappingLine = computed<string>(() => {
    const pct = bootstrapPct.value
    const base = via.value
      ? t('header.torStatusBootstrappingVia', { via: via.value, pct })
      : t('header.torStatusBootstrapping', { pct })
    if (bridgeKind.value !== 'auto' || attempt.value < 2) return base
    return `${base} · ${t('header.torStatusAttempt', { n: attempt.value })}`
  })

  const statusLine = computed<string>(() => {
    switch (status.value) {
      case 'off':
        return enabled.value ? t('header.torStatusStopping') : t('header.torStatusOff')
      case 'installing':
        return installProgressText(install.value, {
          downloading: 'header.torStatusInstalling',
          preparing: 'header.torStatusInstallingShort',
        })
      case 'starting':
        return fetchingBridges.value
          ? t('header.torStatusFetchingBridges')
          : t('header.torStatusStarting')
      case 'bootstrapping':
        return bootstrappingLine.value
      case 'ready':
        return via.value
          ? t('header.torStatusReadyVia', { via: via.value })
          : t('header.torStatusReady')
      case 'failed':
        return failedLine.value
      default:
        return ''
    }
  })

  const progressPct = computed<number>(() => {
    if (status.value === 'installing' && install.value) {
      return install.value.fraction * 100
    }
    if (status.value === 'bootstrapping') return bootstrapPct.value
    if (status.value === 'ready') return 100
    return 0
  })

  const showProgress = computed<boolean>(
    () =>
      status.value === 'installing' ||
      status.value === 'bootstrapping' ||
      status.value === 'starting'
  )

  async function onTriggerClick(): Promise<void> {
    // Без Tor меню всё равно нужно, если есть выбор подключения.
    if (!available.value && !direct) {
      info({
        title: t('header.torDesktopOnlyTitle'),
        content: t('header.torDesktopOnlyContent'),
      })
      return
    }
    visible.value = !visible.value
  }

  async function onToggleSwitch(...args: unknown[]): Promise<void> {
    // Switch passes (checked, event); other elements may pass an Event.
    // Stop propagation defensively when an Event is supplied — parent SC_TorMenu
    // also has @click.stop so this is belt-and-braces.
    for (const a of args) {
      if (a && typeof (a as { stopPropagation?: unknown }).stopPropagation === 'function') {
        ;(a as Event).stopPropagation()
        break
      }
    }
    if (!enabled.value) {
      // Согласие при первом включении. Ключ с версией: текст стал честнее (V21 —
      // медиа мимо Tor), и старое «да» на старый текст не считается.
      const seen = localStorage.getItem(TOR_CONSENT_KEY) === '1'
      if (!seen) {
        const ok = await new Promise<boolean>((resolve) => {
          ask({
            title: t('header.torEnableTitle'),
            content: t(
              builtin.value ? 'header.torEnableContentAndroid' : 'header.torEnableContent'
            ),
            okText: t('header.torEnableOk'),
            cancelText: t('header.cancel'),
            onOk: () => {
              localStorage.setItem(TOR_CONSENT_KEY, '1')
              resolve(true)
            },
            onCancel: () => resolve(false),
          })
        })
        if (!ok) return
      }
      await tor.enable()
    } else {
      await tor.disable()
    }
  }

  function onSelectKind(kind: TorBridgeKind): void {
    localKind.value = kind
    localUseBridges.value = kind !== 'none'
    dirty.value = true
  }

  function onCustomTextareaInput(e: Event): void {
    const value = (e.target as HTMLTextAreaElement | null)?.value ?? ''
    localCustom.value = value
    dirty.value = true
  }

  /** Свежие мосты от Tor Project заменяют список: старые, скорее всего, и не работали. */
  async function onRequestBridges(): Promise<void> {
    requesting.value = true
    requestNote.value = null
    try {
      const result = await tor.requestBridges()
      if (result.bridges.length) {
        localCustom.value = result.bridges.join('\n')
        dirty.value = true
      }
      requestNote.value = t('header.torRequestBridgesDone', { n: result.bridges.length })
    } catch (e) {
      requestNote.value = t('header.torRequestBridgesFailed', {
        message: userErrorText(e, t('common.networkUnavailable')),
      })
    } finally {
      requesting.value = false
    }
  }

  /** После неудачи — тот же выбор заново: Moat мог выдать новые мосты. */
  async function onRetry(): Promise<void> {
    await tor.applyAndRestart({
      useBridges: useBridges.value,
      kind: bridgeKind.value,
      customBridges: customBridges.value,
    })
  }

  async function onApplyBridges(): Promise<void> {
    dirty.value = false
    requestNote.value = null
    await tor.applyAndRestart({
      useBridges: localUseBridges.value,
      kind: localKind.value,
      customBridges: localCustom.value,
    })
  }
  return {
    t,
    visible,
    variant,
    statusLine,
    onTriggerClick,
    direct,
    net,
    modeOptions,
    torOn,
    onSelectMode,
    netStatus,
    enabled,
    available,
    onToggleSwitch,
    status,
    onRetry,
    countryLine,
    stalled,
    builtin,
    showProgress,
    progressPct,
    localKind,
    onSelectKind,
    localCustom,
    CUSTOM_PLACEHOLDER,
    onCustomTextareaInput,
    requesting,
    onRequestBridges,
    requestNote,
    rejectedBridges,
    dirty,
    onApplyBridges,
  }
}
