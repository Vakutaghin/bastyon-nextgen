import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { installProgressText } from '@/helpers/common/install-progress'
import { useTorStore, type TorBridgeKind } from '@/stores/tor-store'
import { countryDisplayName, torTransportLabel } from '@/helpers/tor/tor-transport-label'
import {
  connectionRoute,
  directAvailable,
  type ConnectionMode,
} from '@/helpers/api/direct-nodes/connection-route'
import { CONNECTION_MODES, useConnectionMode } from '@/composables/use-connection-mode'
import { reloadBlocked } from '@/features/navigation/reload-guard'
import { miniAppsBridge } from '@/mini-apps/core/bridge'
import type { DialogOptions } from '@/services/dialog-types'
export function useTorControls(
  info: (options: DialogOptions) => void,
  ask: (options: DialogOptions) => void
) {
  const TOR_CONSENT_KEY = 'tor:seen-consent:v4'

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
  const bridgeRouteHint = computed(() =>
    [
      !builtin.value && status.value !== 'ready' && t('header.torBundleRoute'),
      t('header.torBridgeRoute'),
    ]
      .filter(Boolean)
      .join(' ')
  )
  const bridgeBusy = computed(
    () => tor.routePending || !['ready', 'off', 'failed'].includes(status.value)
  )
  const bridgeProgress = computed(() =>
    install.value ? t('header.torStatusInstallingShort') : t('header.torStatusFetchingBridges')
  )
  const applying = ref(false)
  let edit = 0
  function edited() {
    ++edit
    dirty.value = true
    requestNote.value = null
  }
  const requestNote = ref<string | null>(null)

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
    if (tor.routePending || (enabled.value && status.value === 'off')) return 'busy'
    if (tor.isReady) return 'ready'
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
    if (
      !country.value ||
      !/^[A-Za-z]{2}$/.test(country.value) ||
      tor.routePending ||
      bridgeKind.value !== 'auto'
    )
      return null
    if (status.value === 'off' || status.value === 'installing') return null
    return t('header.torCountry', { country: countryDisplayName(country.value, locale.value) })
  })

  const failedLine = computed<string>(() => {
    if (tor.routeProblem === 'storage') return t('header.torRouteStorage')
    if (tor.routeProblem === 'module') return t('header.torRouteModule')
    if (tor.routeProblem === 'window') return t('header.torRouteWindow')
    if (message.value === 'tor_bridges') return t('header.torApplyFailed')
    if (errorCode.value === 'local_transport') return t('header.torLocalTransport')
    if (errorCode.value === 'process_exited') return t('header.torExited')
    if (errorCode.value === 'all_methods_failed') return t('header.torErrorAllFailed')
    if (errorCode.value === 'no_valid_bridges') return t('header.torErrorNoBridges')
    return t('header.torError')
  })

  const bootstrappingLine = computed<string>(() => {
    const pct = bootstrapPct.value
    const base = via.value
      ? t('header.torStatusBootstrappingVia', { via: via.value, pct })
      : t('header.torStatusBootstrapping', { pct })
    if (bridgeKind.value !== 'auto' || attempt.value < 2) return base
    return `${base} · ${t('header.torStatusAttempt', { n: attempt.value })}`
  })

  const supportCode = computed(() => {
    if (tor.routeProblem) return 'tor_' + tor.routeProblem
    if (message.value === 'tor_bridges') return 'tor_bridges'
    switch (errorCode.value) {
      case 'all_methods_failed':
      case 'no_valid_bridges':
      case 'process_exited':
      case 'local_transport':
        return 'tor_' + errorCode.value
      default:
        return 'tor_failed'
    }
  })
  const mediaHint = computed(() =>
    [
      t(builtin.value ? 'header.torEnableContentAndroid' : 'header.torEnableContent'),
      t('header.torLimits'),
    ].join(' ')
  )
  const statusLine = computed<string>(() => {
    if (tor.disabling) return t('header.torStatusStopping')
    if (tor.routePending) return t('header.torStatusChecking')
    if (builtin.value && !available.value && !enabled.value) return t('header.torModuleMissing')
    switch (status.value) {
      case 'off':
        return enabled.value ? t('header.torStatusStarting') : t('header.torStatusOff')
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
        return failedLine.value + ' (' + supportCode.value + ')'
      default:
        return ''
    }
  })

  const progressPct = computed<number>(() => {
    if (tor.routePending) return 0
    if (status.value === 'installing' && install.value) {
      return install.value.fraction * 100
    }
    if (status.value === 'bootstrapping') return bootstrapPct.value
    if (status.value === 'ready') return 100
    return 0
  })

  const showProgress = computed(() => variant.value === 'busy' && !tor.disabling)

  // Внешний iframe не раскрывает состояние формы. Спрашиваем до закрытия сеанса.
  function changeWarning() {
    return reloadBlocked() || miniAppsBridge.hasOpenFrames() ? t('header.torChangeWarning') : ''
  }
  async function confirmChange() {
    const content = changeWarning()
    if (!content) return true
    return new Promise<boolean>((resolve) =>
      ask({
        title: 'Tor',
        content,
        okText: t('header.apply'),
        cancelText: t('header.cancel'),
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      })
    )
  }

  async function onTriggerClick(): Promise<void> {
    // Без Tor меню всё равно нужно, если есть выбор подключения.
    if (!available.value && !enabled.value && !direct) {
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
    if (tor.disabling) return
    if (!enabled.value) {
      // Новые границы защиты требуют повторного согласия при включении.
      let seen = false
      try {
        seen = localStorage.getItem(TOR_CONSENT_KEY) === '1'
      } catch {
        // Если хранилище недоступно, спрашиваем согласие снова.
      }
      if (!seen) {
        const ok = await new Promise<boolean>((resolve) => {
          ask({
            title: t('header.torEnableTitle'),
            content: [mediaHint.value, bridgeRouteHint.value, changeWarning()]
              .filter(Boolean)
              .join(' '),
            okText: t('header.torEnableOk'),
            cancelText: t('header.cancel'),
            onOk: () => {
              try {
                localStorage.setItem(TOR_CONSENT_KEY, '1')
              } catch {
                // Сохранение самого режима проверяет tor-store.
              }
              resolve(true)
            },
            onCancel: () => resolve(false),
          })
        })
        if (!ok) return
      } else if (!(await confirmChange())) return
      await tor.enable()
    } else {
      if (await confirmChange()) await tor.disable()
    }
  }

  function onSelectKind(kind: TorBridgeKind): void {
    localKind.value = kind
    localUseBridges.value = kind !== 'none'
    edited()
  }

  // При открытии клавиатуры WebKit может оставить курсор ниже видимой области.
  const editingField = ref<HTMLTextAreaElement | null>(null)
  function onBridgeFocus(event: FocusEvent) {
    editingField.value = event.type === 'focus' ? (event.target as HTMLTextAreaElement) : null
  }
  watch(editingField, (field, _, cleanup) => {
    if (!field) return
    const viewport = window.visualViewport
    let frame = 0
    function reveal() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (field && field === document.activeElement)
          field.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      })
    }
    reveal()
    window.addEventListener('resize', reveal)
    viewport?.addEventListener('resize', reveal)
    cleanup(() => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', reveal)
      viewport?.removeEventListener('resize', reveal)
    })
  })

  function onCustomTextareaInput(e: Event): void {
    const value = (e.target as HTMLTextAreaElement | null)?.value ?? ''
    localCustom.value = value
    edited()
  }

  /** Свежие мосты от Tor Project заменяют список: старые, скорее всего, и не работали. */
  async function onRequestBridges(): Promise<void> {
    if (requesting.value || applying.value || bridgeBusy.value) return
    const version = edit
    requesting.value = true
    requestNote.value = null
    try {
      const result = await tor.requestBridges()
      if (edit !== version) return
      if (result.bridges.length) {
        localCustom.value = result.bridges.join('\n')
        dirty.value = true
      }
      requestNote.value = result.bridges.length
        ? t('header.torRequestBridgesDone', { n: result.bridges.length })
        : t('header.torErrorNoBridges')
    } catch {
      if (edit !== version) return
      requestNote.value = t('header.torRequestBridgesFailed', {
        message: t('common.networkUnavailable'),
      })
    } finally {
      requesting.value = false
    }
  }

  /** После неудачи — тот же выбор заново: Moat мог выдать новые мосты. */
  async function onRetry(): Promise<void> {
    if (!(await confirmChange())) return
    if (tor.routeProblem) return tor.retryRoute()
    await tor.restart()
  }

  async function onApplyBridges(): Promise<void> {
    if (!dirty.value || applying.value || requesting.value) return
    const version = edit
    applying.value = true
    requestNote.value = null
    try {
      if (enabled.value && (!(await confirmChange()) || edit !== version)) return
      await tor.applyAndRestart({
        useBridges: localUseBridges.value,
        kind: localKind.value,
        customBridges: localCustom.value,
      })
      if (edit !== version) return
      if (rejectedBridges.value.length) {
        requestNote.value = t('header.torPartial', {
          accepted: customBridges.value.split('\\n').length,
          rejected: rejectedBridges.value.length,
        })
        return
      }
      localCustom.value = customBridges.value
      dirty.value = false
    } catch (error) {
      if (edit !== version) return
      const code = error instanceof Error ? error.message : ''
      requestNote.value =
        code === 'tor_no_bridges'
          ? t('header.torErrorNoBridges')
          : code === 'tor_storage'
            ? t('header.torRouteStorage')
            : t('header.torApplyFailed')
    } finally {
      applying.value = false
    }
  }
  return {
    t,
    visible,
    variant,
    statusLine,
    mediaHint,
    pending: computed(() => tor.routePending),
    onTriggerClick,
    direct,
    net,
    modeOptions,
    torOn,
    onSelectMode,
    netStatus,
    enabled,
    available,
    routeProblem: computed(() => tor.routeProblem),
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
    onBridgeFocus,
    onCustomTextareaInput,
    requesting,
    bridgeRouteHint,
    bridgeProgress,
    bridgeBusy,
    applying,
    onRequestBridges,
    requestNote,
    rejectedBridges,
    dirty,
    onApplyBridges,
  }
}
