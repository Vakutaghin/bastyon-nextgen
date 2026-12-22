/**
 * Узел доставки (propagation node): хранит сообщения, пока собеседник не в
 * сети, до 30 дней. Выбранный узел получает наши письма офлайн-собеседникам,
 * а «Получить сообщения» забирает с него адресованное нам.
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { DELIVERY_MINUTES } from '@/mesh/store/rns-delivery'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useMeshAction } from './use-mesh-page'

export function useRnsPropagation() {
  const { t, te } = useI18n()
  const rns = useReticulumStore()
  const { config, propagationNodes, syncState, syncing, choosing, status } = storeToRefs(rns)
  const act = useMeshAction()

  const interval = computed({
    get: () => config.value.syncMinutes,
    set: (syncMinutes: number) => void act(() => rns.updateConfig({ syncMinutes })),
  })

  const syncText = computed(() => {
    const s = syncState.value
    if (!s) return ''
    if (s.state === 'done') return t('mesh.rns.propagation.done', { n: s.received }, s.received)
    if (s.state === 'failed') {
      const key = `mesh.errors.${s.reason}`
      return s.reason && te(key) ? t(key) : t('mesh.rns.propagation.failed')
    }
    return t('mesh.rns.propagation.syncing')
  })

  function heard(dest: string): boolean {
    return propagationNodes.value.some((p) => p.dest === dest)
  }

  async function choose(dest: string | null): Promise<void> {
    await act(() => rns.updateConfig({ propagationNode: dest }))
  }

  async function sync(): Promise<void> {
    await act(() => rns.sync())
  }
  return {
    t,
    config,
    interval,
    DELIVERY_MINUTES,
    choosing,
    propagationNodes,
    status,
    syncing,
    syncText,
    heard,
    choose,
    sync,
  }
}
