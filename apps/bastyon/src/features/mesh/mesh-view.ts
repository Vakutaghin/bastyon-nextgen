import { MESH_VIEW_PREFIX } from '@/blockchain/constants/storage'

export type MeshTab = 'meshtastic' | 'meshcore' | 'reticulum'
export type NetworkFilter = 'all' | 'bastyon' | 'mesh'
type Owner = string | null | undefined
type View = 'tab' | 'filter'
export function readView(owner: Owner, view: View) {
  if (!owner) return null
  try {
    return localStorage.getItem(MESH_VIEW_PREFIX + owner + ':' + view)
  } catch {
    return null
  }
}
export function saveView(owner: Owner, view: View, value: MeshTab | NetworkFilter) {
  if (!owner) return
  try {
    localStorage.setItem(MESH_VIEW_PREFIX + owner + ':' + view, value)
  } catch {
    /* Keep the choice in the current view when storage is disabled. */
  }
}
export function initialTab(
  query: unknown,
  saved: unknown,
  rnsAvailable: boolean,
  running: boolean,
  mt: string,
  mc: string
): MeshTab {
  for (const candidate of [query, saved]) {
    if (
      candidate === 'meshcore' ||
      candidate === 'meshtastic' ||
      (candidate === 'reticulum' && rnsAvailable)
    )
      return candidate
  }
  if (rnsAvailable && running) return 'reticulum'
  if (mc === 'connected' && mt !== 'connected') return 'meshcore'
  return mt === 'idle' && mc !== 'idle' ? 'meshcore' : 'meshtastic'
}
