import { computed, watch, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useIpfsStore } from '@/stores/ipfs-store'
import { installProgressText } from '@/helpers/common/install-progress'

export function useIpfsModule() {
  const { t } = useI18n()
  const ipfs = useIpfsStore()

  const pinEndpoint = ref('')
  const pinKey = ref('')
  const pinSaving = ref(false)

  const pinFailed = ref(false)
  let revision = 0
  watch(
    () => ipfs.modalOpen,
    () => {
      revision++
      pinEndpoint.value = ''
      pinKey.value = ''
      pinFailed.value = false
    },
    { flush: 'sync' }
  )
  const title = computed<string>(() => {
    switch (ipfs.modalPhase) {
      case 'desktop-only':
        return t('header.ipfsDesktopOnlyTitle')
      case 'tor-blocked':
        return t('header.ipfsTorBlockedTitle')
      case 'pin-config':
        return t('header.ipfsPinConfigTitle')
      case 'consent':
        return t('header.ipfsConsentTitle')
      default:
        return t('header.ipfsInstallTitle')
    }
  })

  async function configure(clear: boolean) {
    if (pinSaving.value) return
    const current = revision
    pinSaving.value = true
    pinFailed.value = false
    try {
      const ok = clear
        ? await ipfs.clearPinService()
        : await ipfs.setPinService(pinEndpoint.value.trim(), pinKey.value.trim())
      if (current !== revision) return
      if (ok) ipfs.closeModal()
      else pinFailed.value = true
    } finally {
      pinSaving.value = false
    }
  }

  const progressLine = computed<string>(() => {
    if (ipfs.status === 'installing' && ipfs.install) {
      return installProgressText(ipfs.install, {
        downloading: 'header.ipfsInstallingProgress',
        preparing: 'header.ipfsPreparing',
      })
    }
    if (ipfs.status === 'starting') return t('header.ipfsStarting')
    return t('header.ipfsPreparing')
  })

  const progressPct = computed<number>(() => {
    if (ipfs.status === 'installing' && ipfs.install) return ipfs.install.fraction * 100
    if (ipfs.status === 'starting') return 97
    return 0
  })
  return {
    ipfs,
    pinEndpoint,
    pinKey,
    pinSaving,
    onSavePin: () => configure(false),
    onClearPin: () => configure(true),
    title,
    progressLine,
    progressPct,
    pinFailed,
  }
}
