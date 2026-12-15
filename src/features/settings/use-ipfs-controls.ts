import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { installProgressText } from '@/helpers/common/install-progress'
import { useIpfsStore } from '@/stores/ipfs-store'
import type { DialogOptions } from '@/services/dialog-types'
export function useIpfsControls(info: (options: DialogOptions) => void) {
  const { t } = useI18n()

  const ipfs = useIpfsStore()
  const { available, status, message, install, installed, busy } = storeToRefs(ipfs)

  const router = useRouter()
  const visible = ref(false)
  /** IPFS-браузер: адресная строка для ссылки IPFS. */
  const browserOpen = ref(false)

  function openBrowser(): void {
    visible.value = false
    browserOpen.value = true
  }

  onMounted(() => {
    ipfs.hydrate().catch(() => {})
  })

  const variant = computed<'off' | 'busy' | 'ready' | 'failed'>(() => {
    if (status.value === 'running') return 'ready'
    if (status.value === 'failed') return 'failed'
    if (status.value === 'installing' || status.value === 'starting') return 'busy'
    return 'off'
  })

  const statusLine = computed<string>(() => {
    switch (status.value) {
      case 'installing':
        return installProgressText(install.value, {
          downloading: 'header.ipfsInstallingProgress',
          preparing: 'header.ipfsPreparing',
        })
      case 'starting':
        return t('header.ipfsStarting')
      case 'running':
        return t('header.ipfsStatusRunning')
      case 'failed':
        return message.value
          ? t('header.ipfsStatusError', { message: message.value })
          : t('header.ipfsError')
      default:
        return installed.value ? t('header.ipfsStatusStopped') : t('header.ipfsStatusNotInstalled')
    }
  })

  const showProgress = computed<boolean>(
    () => status.value === 'installing' || status.value === 'starting'
  )

  const progressPct = computed<number>(() => {
    if (status.value === 'installing' && install.value) return install.value.fraction * 100
    if (status.value === 'starting') return 97
    return 0
  })

  function onTriggerClick(): void {
    if (!available.value) {
      info({
        title: t('header.ipfsDesktopOnlyTitle'),
        content: t('header.ipfsDesktopOnlyContent'),
      })
      return
    }
    visible.value = !visible.value
  }

  /**
   * Под Tor модуль IPFS недоступен целиком: Kubo не торифицирован (светит IP, а при
   * раздаче — ещё и становится провайдером файла под реальным IP). Показываем ту же
   * модалку, что и при открытии ссылок.
   */
  function torBlocked(): boolean {
    if (!ipfs.torActive) return false
    ipfs.showTorBlocked()
    return true
  }

  function onEnable(): void {
    if (torBlocked()) return
    void ipfs.enable()
  }

  function openMyFiles(): void {
    visible.value = false
    void router.push('/my-files')
  }
  return {
    t,
    visible,
    variant,
    statusLine,
    onTriggerClick,
    showProgress,
    progressPct,
    status,
    ipfs,
    busy,
    onEnable,
    installed,
    openMyFiles,
    openBrowser,
    browserOpen,
  }
}
