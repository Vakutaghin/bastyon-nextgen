import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppLockStore } from '@/stores/app-lock-store'
import { getVaultLevel } from '@/blockchain/storage'
import {
  AUTO_LOCK_OPTIONS,
  type AutoLockAfter,
  type LockKind,
} from '@/helpers/app-lock/app-lock-config'
import { appToast } from '@/services/toast/app-toast'
export function useAppLockSection() {
  const { t } = useI18n()
  const appLock = useAppLockStore()

  // Сейф — модульный синглтон, не реактивный: читаем при открытии вкладки.
  const available = ref(appLock.available())
  const passphrase = ref(getVaultLevel() === 'passphrase')

  onMounted(() => {
    appLock.refresh()
    available.value = appLock.available()
    passphrase.value = getVaultLevel() === 'passphrase'
  })

  const autoLockOptions = computed(() =>
    AUTO_LOCK_OPTIONS.map((value) => ({ value, label: t(`appLock.autoLock.${value}`) }))
  )

  function onAutoLock(value: unknown): void {
    if (AUTO_LOCK_OPTIONS.includes(value as AutoLockAfter))
      appLock.setAutoLock(value as AutoLockAfter)
  }

  const setupOpen = ref(false)
  const setupKind = ref<LockKind>('pin')

  watch(
    () => appLock.locked,
    (locked) => {
      if (locked) setupOpen.value = false
    },
    { flush: 'sync' }
  )
  function openSetup(kind: LockKind): void {
    setupKind.value = kind
    setupOpen.value = true
  }

  async function onChange(): Promise<void> {
    if (!(await appLock.confirm())) return
    openSetup(appLock.kind ?? 'pin')
  }

  async function onDisable(): Promise<void> {
    if (!(await appLock.confirm())) return
    appLock.disable()
    appToast.success({ message: t('appLock.disabled') })
  }
  return {
    t,
    appLock,
    available,
    passphrase,
    autoLockOptions,
    onAutoLock,
    setupOpen,
    setupKind,
    openSetup,
    onChange,
    onDisable,
  }
}
