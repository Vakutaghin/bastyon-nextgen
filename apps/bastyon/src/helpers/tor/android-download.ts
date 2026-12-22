import { androidPolicy } from './tor-bridge'
import { torRoute } from './tor-gate'
import { checkRoute, routeSignal } from './route-lifetime'

export interface AndroidDownload {
  epoch: number
  throughTor: boolean
}

export async function androidDownloadRoute(signal = routeSignal()): Promise<AndroidDownload> {
  const mode = await torRoute('download', signal)
  const { epoch, wanted, storageError } = await androidPolicy()
  checkRoute(signal)
  if (
    storageError ||
    wanted !== (mode === 'tor') ||
    typeof epoch !== 'number' ||
    !Number.isSafeInteger(epoch)
  )
    throw new Error('tor_route_changed')
  return { epoch, throughTor: wanted }
}
