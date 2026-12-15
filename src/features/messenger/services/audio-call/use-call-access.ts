import { useTorStore } from '@/stores/tor-store'
import { torEnabledInStorage } from '@/helpers/tor/tor-gate'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { saveCallAccess, type AccessChoice, type AccessIssue } from './access'
import { ref, type Ref } from 'vue'
import type { MatrixClient } from 'matrix-js-sdk'
import { getAddressFromMatrixId } from '../../helpers'
import { audioCallPeer } from './policy'

export function useCallAccess(client: Ref<MatrixClient | null>, revision: Ref<number>) {
  const tor = useTorStore()
  const relations = useUserRelationsStore()
  const pendingRoom = ref('')
  const torOn = () => tor.enabled || torEnabledInStorage()
  function inspect(room: string) {
    // Matrix models are mutable. SDK state/account-data events invalidate this read.
    void revision.value
    const c = client.value
    if (
      !c?.getDeviceId() ||
      torOn() ||
      typeof window.RTCPeerConnection !== 'function' ||
      !navigator.mediaDevices?.getUserMedia ||
      !c.supportsVoip()
    )
      return null
    const p = audioCallPeer(c, room, (id) => {
      const address = getAddressFromMatrixId(id)
      return !!address && relations.isBlocked(address)
    })
    if (!p) return null
    return { ...p, unchecked: !!getAddressFromMatrixId(p.id) && !relations.blocksLoaded }
  }
  function peer(room: string) {
    const p = inspect(room)
    return p?.unchecked ? null : p
  }
  function eligible(room: string) {
    const p = peer(room)
    return p?.mine && p.theirs ? p : null
  }
  function action(room: string) {
    const p = inspect(room)
    if (!p || !client.value?.isInitialSyncComplete()) return null
    if (p.unchecked) return 'checkBlocks'
    if (p.mine && p.theirs) return 'dial'
    if (p.theirs && p.requestedBy === p.id) return 'allow'
    if (p.mine && p.requestedBy === client.value.getUserId()) return 'pending'
    return 'request'
  }
  async function permission(room: string, choice: AccessChoice, retry?: AccessIssue['retry']) {
    const c = client.value
    const mode = action(room)
    if (
      !c ||
      !mode ||
      mode === 'checkBlocks' ||
      pendingRoom.value ||
      (retry
        ? retry.choice !== choice
        : (choice === 'request' && mode !== 'request') ||
          ((choice === 'allow' || choice === 'decline') && mode !== 'allow'))
    )
      return
    const id = peer(room)?.id
    pendingRoom.value = room
    try {
      const issue = await saveCallAccess(
        c,
        room,
        choice,
        () => client.value === c && !!id && peer(room)?.id === id,
        retry?.version
      )
      if (client.value === c) return issue
    } finally {
      if (client.value === c) pendingRoom.value = ''
    }
  }

  return { relations, pendingRoom, inspect, peer, eligible, action, permission }
}
