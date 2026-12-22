import Modal from '@/components/modal'
import { useIpfsSend as useSend } from '@/features/messenger/room/use-ipfs-send'
export function useIpfsSend(send: (text: string) => void, active?: () => boolean) {
  return useSend(send, (opts) => Modal.error(opts), active)
}
