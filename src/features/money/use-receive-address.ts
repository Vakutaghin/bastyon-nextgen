import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { generateQRCode } from '@/blockchain/utils/qr-code'
const COPIED_RESET_TIMEOUT = 2000

export function useReceiveAddress() {
  const { t } = useI18n()
  const authStore = useAuthStore()

  const receiveTarget = ref<'main' | 'additional'>('main')
  const showReceiveAddress = ref(false)
  const copied = ref(false)
  const qrDataUrl = ref<string>('')

  const currentAddress = computed(() => authStore.getUserAddress)

  /**
   * Приём — только на основной кошелёк (решение Р2 по V6).
   *
   * Дополнительные кошельки — P2SH-P2WPKH, а ни один путь отправки в этом
   * клиенте не подписывает P2SH-вход (`addInput` без redeemScript). Монеты,
   * пришедшие на такой адрес, отсюда не потратить, поэтому предлагать его для
   * приёма нечестно. Баланс доп. кошельков виден во вкладке «Балансы», трата —
   * в roadmap.
   */
  const receiveAddressOptions = computed(() => {
    const hasMain = !!currentAddress.value
    return hasMain ? [{ value: 'main' as const, label: t('wallet.mainWallet') }] : []
  })

  const selectedReceiveAddress = computed<string>(() => currentAddress.value ?? '')

  const copyFailed = ref(false)
  let reset: ReturnType<typeof setTimeout> | undefined
  let generation = 0
  function invalidate() {
    generation++
    clearTimeout(reset)
    copied.value = false
    copyFailed.value = false
    qrDataUrl.value = ''
  }
  onScopeDispose(invalidate)
  watch(
    [showReceiveAddress, selectedReceiveAddress],
    async ([show, addr]) => {
      invalidate()
      if (!show || !addr) return
      const request = generation
      try {
        const qr = await generateQRCode(addr, { width: 220 })
        if (request === generation) qrDataUrl.value = qr
      } catch {
        // Текст адреса остается доступен для ручного копирования.
      }
    },
    { flush: 'sync' }
  )

  async function copyAddress() {
    const addr = selectedReceiveAddress.value
    if (!addr) return
    const request = generation
    clearTimeout(reset)
    copyFailed.value = copied.value = false
    try {
      await navigator.clipboard.writeText(addr)
      if (request !== generation) return
      copied.value = true
      reset = setTimeout(() => {
        copied.value = false
      }, COPIED_RESET_TIMEOUT)
    } catch {
      if (request === generation) copyFailed.value = true
    }
  }

  return {
    copyFailed,
    receiveTarget,
    showReceiveAddress,
    copied,
    qrDataUrl,
    receiveAddressOptions,
    selectedReceiveAddress,
    copyAddress,
  }
}
