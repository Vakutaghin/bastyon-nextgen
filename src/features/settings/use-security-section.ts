import { formatLongDate } from '@/helpers/common/date-formatter'
import { ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useVaultSecurity } from './use-vault-security'
import { getBackupStatus, type BackupState } from '@/helpers/backup/backup-verification'
import { useAuthStore } from '@/stores'
import { appToast } from '@/services/toast/app-toast'
export function useSecuritySection() {
  const { t } = useI18n()
  const { level, degraded, busy, requestPersistentStorage, enable, disable } = useVaultSecurity()

  const MIN_LEN = 8

  const levelLabel = computed(() => {
    if (degraded.value) return t('vault.levelDegraded')
    return level.value === 'passphrase' ? t('vault.levelPassphrase') : t('vault.levelDevice')
  })
  const levelDesc = computed(() => {
    if (degraded.value) return t('vault.levelDegradedDesc')
    return level.value === 'passphrase'
      ? t('vault.levelPassphraseDesc')
      : t('vault.levelDeviceDesc')
  })

  onMounted(() => {
    // Снижаем риск вытеснения device-ключа (силент, decision «тихо + storage.persist»).
    requestPersistentStorage()
  })

  // ─── backup check (VP-7/VP-8) ─────────────────────────────────────────────────
  const authStore = useAuthStore()
  const backupStatus = ref<{ state: BackupState; verifiedAt: number | null }>(
    getBackupStatus(authStore.getUserAddress || '')
  )
  const backupStatusLabel = computed(() => {
    const st = backupStatus.value
    if (st.state === 'never' || !st.verifiedAt) return t('vault.backupStatusNever')
    const date = formatLongDate(st.verifiedAt)
    return st.state === 'ok'
      ? t('vault.backupStatusOk', { date })
      : t('vault.backupStatusStale', { date })
  })

  const backupCheckOpen = ref(false)
  // Зачем открыли челлендж: сама по себе проверка или шаг 1 включения passphrase.
  let backupCheckPurpose: 'standalone' | 'enable' = 'standalone'

  function openBackupCheck(purpose: 'standalone' | 'enable'): void {
    backupCheckPurpose = purpose
    backupCheckOpen.value = true
  }

  function onBackupVerified(): void {
    backupCheckOpen.value = false
    backupStatus.value = getBackupStatus(authStore.getUserAddress || '')
    appToast.success({ message: t('vault.backupVerifiedToast') })
    if (backupCheckPurpose === 'enable') openEnableForm()
  }

  // ─── enable ───────────────────────────────────────────────────────────────────
  const enableOpen = ref(false)
  // Включение уничтожает device-ключ: забытый пароль = только 12 слов. Поэтому
  // сначала челлендж по словам (не галочка «я записал»), потом пароль.
  const backupConfirmed = ref(false)
  const pw1 = ref('')
  const pw2 = ref('')
  const enableError = ref('')

  const canEnable = computed(
    () => backupConfirmed.value && pw1.value.length >= MIN_LEN && pw1.value === pw2.value
  )

  function openEnable(): void {
    backupConfirmed.value = false
    openBackupCheck('enable')
  }

  function openEnableForm(): void {
    backupConfirmed.value = true
    pw1.value = ''
    pw2.value = ''
    enableError.value = ''
    enableOpen.value = true
  }

  async function onEnable(): Promise<void> {
    if (busy.value || !enableOpen.value) return
    if (pw1.value.length < MIN_LEN) {
      enableError.value = t('vault.passphraseTooShort')
      return
    }
    if (pw1.value !== pw2.value) {
      enableError.value = t('vault.passphraseMismatch')
      return
    }
    if (!backupConfirmed.value) return
    const ok = await enable(pw1.value)
    if (ok) {
      // Пароль после включения в состоянии не держим (N6).
      pw1.value = ''
      pw2.value = ''
      enableOpen.value = false
    }
  }

  // ─── disable ────────────────────────────────────────────────────────────────────
  const disableOpen = ref(false)
  const pwCurrent = ref('')

  function openDisable(): void {
    pwCurrent.value = ''
    disableOpen.value = true
  }

  async function onDisable(): Promise<void> {
    if (busy.value || !disableOpen.value || !pwCurrent.value) return
    const ok = await disable(pwCurrent.value)
    // После попытки пароль не нужен: при ошибке его всё равно вводят заново (N6).
    pwCurrent.value = ''
    if (ok) disableOpen.value = false
  }
  watch(
    enableOpen,
    (open) => {
      if (!open) {
        pw1.value = ''
        pw2.value = ''
        backupConfirmed.value = false
      }
    },
    { flush: 'sync' }
  )
  watch(
    disableOpen,
    (open) => {
      if (!open) pwCurrent.value = ''
    },
    { flush: 'sync' }
  )
  return {
    t,
    level,
    degraded,
    busy,
    levelLabel,
    levelDesc,
    backupStatus,
    backupStatusLabel,
    backupCheckOpen,
    openBackupCheck,
    onBackupVerified,
    enableOpen,
    pw1,
    pw2,
    enableError,
    canEnable,
    openEnable,
    onEnable,
    disableOpen,
    pwCurrent,
    openDisable,
    onDisable,
  }
}
