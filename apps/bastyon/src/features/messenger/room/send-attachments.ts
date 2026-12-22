import { protectOperation } from '@/features/navigation/reload-guard'
import { useMessengerStore } from '../store'
import { tooLargeForChat } from './too-large-for-chat'
export async function sendAttachments(
  chatId: string,
  files: File[],
  canSendIpfs: boolean,
  options?: { asFile: boolean }
) {
  const store = useMessengerStore()
  const asFile = options?.asFile === true
  // Пузыри фото — сразу, все: раньше каждое следующее появлялось, только когда
  // догрузилось предыдущее. Уходят по очереди, в порядке выбора, и в тот чат,
  // где их выбрали, — даже если за время загрузки открыли другой.
  const queue: Array<() => Promise<void>> = []
  for (const file of files) {
    if (tooLargeForChat(file, canSendIpfs, asFile)) continue
    if (!asFile && file.type.startsWith('image/')) {
      const send = store.stageImage(chatId, file, { name: file.name })
      if (send) queue.push(send)
    } else {
      // Видео и прочие файлы отправляются как m.file — отдельный m.video отключён.
      queue.push(() => store.sendFile(chatId, file, { name: file.name }))
    }
  }
  for (const send of queue) {
    try {
      await protectOperation(send())
    } catch (e) {
      // Не ушло одно — остальные всё равно уходят.
      console.error('[ChatRoom] attachment not sent:', e)
    }
  }
}
