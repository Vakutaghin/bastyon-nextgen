import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { parseIpfsInput, type IpfsInput } from '@/helpers/ipfs/ipfs-link'
import { forgetRecent, ipfsAddress, loadRecent, rememberRecent } from '@/helpers/ipfs/ipfs-recent'

export function useIpfsBrowser(
  visible: () => boolean,
  focus: () => void,
  openLink: (link: IpfsInput) => void
) {
  const { t } = useI18n()
  const address = ref('')
  const error = ref('')
  const recent = ref<string[]>([])

  // Открыли — пустая строка с курсором, как новая вкладка: можно сразу вставлять.
  watch(
    visible,
    async (open) => {
      if (!open) return
      address.value = ''
      error.value = ''
      recent.value = loadRecent()
      await nextTick()
      focus()
    },
    { immediate: true }
  )

  watch(address, () => {
    error.value = ''
  })

  function go(text: string): void {
    const link = parseIpfsInput(text)
    if (!link) {
      error.value = t('header.ipfsBrowserInvalid')
      return
    }
    // Приватную ссылку не запоминаем: в ней ключ от файла.
    if (!link.secret) recent.value = rememberRecent(ipfsAddress(link.target))
    openLink(link)
  }
  return { address, error, recent, forgetRecent, go }
}
