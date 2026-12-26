/**
 * Собеседники LXMF: кто объявился в сети, написать по адресу, открыть
 * бумажное сообщение (ссылка `lxm://` или её QR-код).
 */
import { appToast } from '@/services/toast/app-toast'
import { useTorStore } from '@/stores/tor-store'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { rnsIngest } from '@/mesh/reticulum/rns-api'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useMeshAction, useMeshOpenChat, useRnsPeerMeta } from './use-mesh-page'

export function useRnsPeers() {
  const { t } = useI18n()
  const rns = useReticulumStore()
  const { contacts } = storeToRefs(rns)
  const limit = ref(50)
  const shown = computed(() => contacts.value.slice(0, limit.value))
  const empty = computed(() => {
    if (rns.interfaces.length) return t('mesh.rns.peers.empty')
    if (rns.config.interfaces.some((i) => i.kind !== 'rnode')) {
      if (useTorStore().wantsTor) return t('mesh.blockedTor')
      if (rns.startedWithTor) return t('mesh.restartTor')
    }
    return t('mesh.rns.node.noInterfaces')
  })
  const meta = useRnsPeerMeta()
  const describe = (p: Parameters<typeof meta>[0]) => meta(p, true)
  const { writeToLxmf } = useMeshOpenChat()

  const addressInput = ref('')
  const addressValid = computed(() => /^[0-9a-f]{32}$/i.test(addressInput.value.trim()))

  const act = useMeshAction()
  const paperInput = ref('')
  const isPaper = (uri: string) => /^lxm:\/\/[\w\-/]+={0,2}$/.test(uri.trim())
  const paperValid = computed(() => isPaper(paperInput.value))
  const scanning = ref(false)

  async function openPaper(uri: string): Promise<void> {
    if (!isPaper(uri)) {
      appToast.error({ message: t('mesh.errors.rns_bad_paper') })
      return
    }
    if (await act(() => rnsIngest(uri.trim()), t('mesh.rns.paper.done'))) paperInput.value = ''
  }

  function onScanned(text: string): void {
    scanning.value = false
    void openPaper(text)
  }

  async function writeByAddress(): Promise<void> {
    if (!addressValid.value) return
    const dest = addressInput.value.trim().toLowerCase()
    addressInput.value = ''
    await writeToLxmf(dest, rns.peerName(dest))
  }
  return {
    t,
    contacts,
    limit,
    empty,
    shown,
    describe,
    writeToLxmf,
    addressInput,
    addressValid,
    paperInput,
    paperValid,
    scanning,
    openPaper,
    onScanned,
    writeByAddress,
  }
}
