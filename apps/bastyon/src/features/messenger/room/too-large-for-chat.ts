// Файл больше лимита чат-сервер не примет. Раньше такой файл молча не
// уходил (только console.error) — теперь человек видит, почему, и как
// отправить иначе: через IPFS на десктопе.
import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import { formatFileSize } from '@/helpers/common/format-file-size'
import {
  FILE_SIZE_LIMIT_BYTES,
  IMAGE_SIZE_LIMIT_BYTES,
} from '@/features/messenger/store/messenger-chat-store/use-media-sending'

/**
 * true — файл слишком большой для чата, человеку показано предупреждение.
 * `asFile` — картинка уходит файлом (через «Файл»), и предел у неё файловый.
 */
export function tooLargeForChat(file: File, canSendIpfs: boolean, asFile = false): boolean {
  const limit =
    !asFile && file.type.startsWith('image/') ? IMAGE_SIZE_LIMIT_BYTES : FILE_SIZE_LIMIT_BYTES
  if (file.size <= limit) return false
  appToast.warning({
    message: t('messenger.fileTooLarge', { name: file.name, limit: formatFileSize(limit) }),
    description: t(canSendIpfs ? 'messenger.fileTooLargeIpfs' : 'messenger.fileTooLargeDesktop'),
  })
  return true
}
