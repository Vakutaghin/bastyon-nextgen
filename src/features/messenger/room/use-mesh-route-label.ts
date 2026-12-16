import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { ActiveMeshRoute } from '@/features/messenger/store/messenger-store/use-mesh-routes'
export function useMeshRouteLabel(
  props: { route: ActiveMeshRoute },
  toggle: () => void,
  connect: (net: string) => void
) {
  const { t } = useI18n()

  const text = computed<string>(() => {
    const r = props.route
    if (!r.nets.length) return t('mesh.route.matrixOnly')
    if (r.blockedByKey) return t('mesh.chat.keyConflict')
    if (r.blocked && r.online) return t('mesh.share.startNode')
    if (r.viaMesh && r.net) {
      const net = t(`mesh.networks.${r.net}`)
      return r.online ? t('mesh.route.forced', { net }) : t('mesh.route.offline', { net })
    }
    return r.online ? t('mesh.route.available') : t('mesh.route.offlineNoNode')
  })

  const action = computed<{ label: string; run: () => void } | null>(() => {
    const r = props.route
    if (r.forced && r.online) return { label: t('mesh.route.useServer'), run: toggle }
    if (!r.nets.length) return null
    if (r.keyConflictId && !r.meshId) return null
    if (!r.meshId) {
      const net = r.nets[0] === 'lxmf' || !r.nets[0] ? 'reticulum' : r.nets[0]
      return {
        label: t('mesh.route.startNode'),
        run: () => connect(net),
      }
    }
    if (!r.viaMesh && r.online) return { label: t('mesh.route.useMesh'), run: () => toggle() }
    return null
  })
  return { text, action }
}
