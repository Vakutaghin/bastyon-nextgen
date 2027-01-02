import { rpcEndpoints } from '@nextgen/pocketnet/network'
import { getByPRC } from './request'
import type { GetNodeInfoResponse } from '@/types/rpc-responses/get-node-info'

/** Public read over the current route. A successful ping alone is insufficient. */
export async function checkBlockchain(signal: AbortSignal) {
  const response = (await getByPRC(
    { method: rpcEndpoints.getNodeInfo, parameters: [], options: { auth: false } },
    { signal }
  )) as GetNodeInfoResponse
  const block = response?.data?.lastblock
  if (
    response?.result !== 'success' ||
    response.data?.chain !== 'main' ||
    !block ||
    !Number.isSafeInteger(block.height) ||
    block.height <= 0 ||
    typeof block.hash !== 'string' ||
    !block.hash
  )
    return null
  return block
}
