import {
  inject,
  shallowRef,
  type InjectionKey,
  type ShallowRef,
  provide,
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type Ref,
} from 'vue'
import { embeddedMarketKey } from '@/composables/use-chat-launcher'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { dialogs } from '@/services/dialogs'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import { useTorMedia } from '@/composables/use-tor-media'

export interface FormGuard {
  dirty: () => boolean
  confirm: () => Promise<boolean>
}
export const formGuardKey: InjectionKey<ShallowRef<FormGuard | undefined>> = Symbol('mini-app-form')

export const closingKey = Symbol('mini-app-closing')

export function useMiniAppShell(appId: Ref<string>, embedded: Ref<boolean>) {
  const router = useRouter()
  const { t } = useI18n()
  const store = useAppsStore()
  const app = computed(() => store.byId(appId.value))
  const { mediaBlocked } = useTorMedia()
  const showHint = ref(true)
  const broken = ref(false)
  const closing = ref(false)
  provide(closingKey, closing)
  const guard = shallowRef<FormGuard>()
  provide(formGuardKey, guard)
  const market = inject(embeddedMarketKey, null)
  const chat = useMessengerUiStore()
  watch(
    [embedded, broken, appId],
    ([local, failed]) => {
      if (market) market.value = local && !failed
      // Сворачиваем открытый виджет при переходе в iframe. Явный запрос
      // chat.openRoom по-прежнему может открыть разрешенную переписку.
      if (!local && chat.isOpen) chat.closeWidget()
    },
    { immediate: true }
  )
  let timer: ReturnType<typeof setTimeout>
  let entry: number | undefined
  let source: string | undefined

  watch(
    appId,
    () => {
      const state = window.history.state
      entry = typeof state?.position === 'number' ? state.position : undefined
      const back = state?.back
      source = typeof back === 'string' && /^\/(?!\/|app(?:\/|$))/.test(back) ? back : undefined
      broken.value = false
      closing.value = false
      showHint.value = true
      clearTimeout(timer)
      timer = setTimeout(() => {
        showHint.value = false
      }, 4000)
    },
    { immediate: true }
  )

  function leave() {
    closing.value = true
    const position = window.history.state?.position
    if (source && typeof entry === 'number' && Number.isInteger(position) && position >= entry) {
      router.go(entry - position - 1)
    } else if (embedded.value) void router.replace('/')
    else void router.push('/')
  }

  function askClose() {
    if (guard.value?.dirty() || !app.value || mediaBlocked.value || broken.value) return leave()
    dialogs.confirm({
      title: t('miniapps.closeConfirmTitle', { name: app.value.manifest.name }),
      content: t('miniapps.closeConfirmContent'),
      okText: t('miniapps.close'),
      cancelText: t('miniapps.stay'),
      danger: true,
      centered: true,
      onOk: leave,
    })
  }

  onMounted(() => document.body.classList.add('miniapp-fullscreen'))

  onBeforeUnmount(() => {
    clearTimeout(timer)
    if (market) market.value = false
    document.body.classList.remove('miniapp-fullscreen')
  })
  return { app, broken, showHint, askClose, leave }
}
