/**
 * Собеседники LXMF: кто объявился в сети, написать по адресу, открыть
 * бумажное сообщение (ссылка `lxm://` или её QR-код).
 */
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
  const shown = computed(() => contacts.value.slice(0, 50))
  const describe = useRnsPeerMeta()
  const { writeToLxmf } = useMeshOpenChat()

  const addressInput = ref('')
  const addressValid = computed(() => /^[0-9a-f]{32}$/i.test(addressInput.value.trim()))

  const act = useMeshAction()
  const paperInput = ref('')
  const paperValid = computed(() => /^lxm:\/\/[\w\-/]+=*$/i.test(paperInput.value.trim()))
  const scanning = ref(false)

  async function openPaper(uri: string): Promise<void> {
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
