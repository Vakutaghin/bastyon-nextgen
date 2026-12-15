import { useTemplateRef, computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppLockStore } from '@/stores/app-lock-store'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useModalStore } from '@/stores/modal-store'
import { lockBackground } from '@/services/layers/lock-background'
import { pushBackHandler } from '@/composables/use-back-button'
import { patternToCode } from '@/helpers/app-lock/app-lock-config'
import { appToast } from '@/services/toast/app-toast'
import { useCodeEntry, type CodeInput } from '@/features/settings/lock/use-code-entry'
export function useLockScreen() {
  const { t } = useI18n()
  const router = useRouter()
  const appLock = useAppLockStore()

  const view = ref<'code' | 'recover' | 'signout'>('code')
  const rootRef = useTemplateRef<{ $el: HTMLElement } | HTMLElement>('rootRef')
  const inputRef = useTemplateRef<CodeInput>('inputRef')
  const secretRef = useTemplateRef<{ focus: () => void }>('secretRef')

  const title = computed(() =>
    appLock.kind === 'pattern' ? t('appLock.drawPattern') : t('appLock.enterPin')
  )

  const entry = useCodeEntry({ kind: () => appLock.kind, submit: (code) => appLock.unlock(code) })

  async function onCode(code: string): Promise<void> {
    await entry.enter(code, inputRef.value)
  }

  // ─── код забыт ────────────────────────────────────────────────────────────────

  const secret = ref('')
  const recovering = ref(false)
  const recoverError = ref('')

  function openRecover(): void {
    recoverError.value = ''
    view.value = 'recover'
    void nextTick(() => secretRef.value?.focus())
  }

  async function onRecover(): Promise<void> {
    if (recovering.value) return
    recovering.value = true
    recoverError.value = ''
    try {
      const res = await appLock.recover(secret.value)
      if (res === 'ok') appToast.success({ message: t('appLock.recoverDone') })
      else if (res === 'unknown') recoverError.value = t('appLock.recoverUnknown')
      else recoverError.value = t('appLock.recoverInvalid')
    } finally {
      // Фразу в состоянии не держим ни после успеха, ни после ошибки.
      secret.value = ''
      recovering.value = false
    }
  }

  const signingOut = ref(false)

  async function onSignOut(): Promise<void> {
    if (signingOut.value) return
    signingOut.value = true
    try {
      await useAuthStore().signOut()
      // signOut стирает замок вместе с сейфом; снимаем и экран.
      appLock.disable()
      void router.push('/')
      useModalStore().openAuthModal('login')
    } finally {
      signingOut.value = false
    }
  }

  // ─── что под замком ───────────────────────────────────────────────────────────

  let releaseBackground: (() => void) | null = null
  let releaseBack: (() => void) | null = null

  function rootEl(): HTMLElement | null {
    const r = rootRef.value
    return r instanceof HTMLElement ? r : (r?.$el ?? null)
  }

  async function onLocked(): Promise<void> {
    view.value = 'code'
    secret.value = ''
    recoverError.value = ''
    entry.reset()
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    // «Назад» на Android на замке сворачивает приложение, а не листает то, что под ним.
    releaseBack?.()
    releaseBack = pushBackHandler(() => {
      if (view.value !== 'code') {
        view.value = view.value === 'signout' ? 'recover' : 'code'
        return true
      }
      void import('@capacitor/app').then(({ App }) => App.minimizeApp()).catch(() => {})
      return true
    })
    await nextTick()
    const root = rootEl()
    // Открыли раньше, чем экран появился: оставленный inert погасил бы приложение.
    if (!root || !appLock.locked) return
    releaseBackground?.()
    releaseBackground = lockBackground(root)
    root.focus({ preventScroll: true })
  }

  function onUnlocked(): void {
    releaseBackground?.()
    releaseBackground = null
    releaseBack?.()
    releaseBack = null
  }

  watch(
    () => appLock.locked,
    (locked) => {
      if (locked) void onLocked()
      else onUnlocked()
    },
    { immediate: true }
  )

  let stop: (() => void) | null = null
  onMounted(() => {
    stop = appLock.start()
  })
  onBeforeUnmount(() => {
    stop?.()
    onUnlocked()
  })

  return {
    t,
    appLock,
    view,
    title,
    entry,
    onCode,
    secret,
    recovering,
    recoverError,
    openRecover,
    onRecover,
    signingOut,
    onSignOut,
    patternToCode,
  }
}
