import type { MeshAttachment } from '@/db/types'
import type { Message } from '../../types'
import { routeCapabilities } from '../../room/route-capabilities'
import { t } from '@/i18n'
import { isMeshDialogId } from '@/mesh/ids'
import type { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { dialogs } from '@/services/dialogs'
import { appToast } from '@/services/toast/app-toast'
import { txnIdOf, txnState, duplicateRisk } from '../messenger-chat-store/txn-state'
import type { useMessengerChatStore } from '../messenger-chat-store'
import type { useMeshRoutes } from './use-mesh-routes'

function confirmDuplicate(matrix = false) {
  return new Promise<boolean>((resolve) => {
    dialogs.confirm({
      title: matrix ? t('messenger.retrySend') : t('mesh.chat.retryOriginal'),
      content: t('mesh.chat.deliveryUnknown'),
      okText: t('messenger.retrySend'),
      cancelText: t('messenger.cancel'),
      centered: true,
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
      afterClose: () => resolve(false),
    })
  })
}

export function useRoutedSending(ctx: {
  chatStore: ReturnType<typeof useMessengerChatStore>
  meshChat: ReturnType<typeof useMeshChatStore>
  meshRoutes: ReturnType<typeof useMeshRoutes>
  session: () => number
}) {
  const { chatStore, meshChat, meshRoutes, session } = ctx

  // false - транспорт не принял текст даже в локальную очередь. Оставить черновик.
  async function sendMessage(chatId: string, text: string): Promise<void | false> {
    const run = session()
    const via = isMeshDialogId(chatId)
      ? { kind: 'mesh' as const, id: chatId }
      : await meshRoutes.sendRoute(chatId)
    if (run !== session()) return false
    if (via.kind === 'matrix') return chatStore.sendMessage(chatId, text)
    if (!(await enqueue(via, text))) return false
  }

  type Route = Awaited<ReturnType<typeof meshRoutes.sendRoute>>
  async function enqueue(via: Exclude<Route, { kind: 'matrix' }>, text: string): Promise<boolean> {
    if (via.kind === 'blocked') {
      appToast.error({
        message: t(via.conflict ? 'mesh.chat.keyConflict' : 'mesh.chat.errors.not_connected'),
      })
      return false
    }
    const result = await meshChat.send(via.id, text)
    if (!result.ok) appToast.error({ message: t(`mesh.chat.errors.${result.error}`) })
    return result.ok
  }

  async function sendMeshDraft(
    chatId: string,
    expected: string,
    text: string,
    files: MeshAttachment[],
    target?: Message | null
  ) {
    const run = session()
    const via = await meshRoutes.sendRoute(chatId)
    const route = meshRoutes.state(chatId)
    const options = routeCapabilities(route, target)
    if (
      run !== session() ||
      via.kind !== 'mesh' ||
      via.id !== expected ||
      route?.meshId !== expected ||
      !route.viaMesh ||
      options.reply === 'quote' ||
      (files.length && !options.media)
    )
      return false
    const result = files.length
      ? await meshChat.sendAttachments(via.id, files, text, target?.id)
      : await meshChat.send(via.id, text, { replyTo: target?.id })
    if (!result.ok) appToast.error({ message: t('mesh.chat.errors.' + result.error) })
    return result.ok
  }
  async function replyToMessage(chatId: string, text: string, id: string) {
    const route = meshRoutes.state(chatId)
    if (!routeCapabilities(route).matrix || !id.startsWith('$')) return false
    return chatStore.replyToMessage(chatId, text, id)
  }
  const retrying = new Set<string>()
  async function retryMessage(chatId: string, messageId: string): Promise<void> {
    // В общей ленте у сообщения остается id исходного mesh-диалога.
    // Даже после возврата Matrix повтор идет только через тот же узел.
    if (isMeshDialogId(chatId)) {
      await meshChat.retry(chatId, messageId, confirmDuplicate, () => {
        appToast.error({ message: t('mesh.chat.retryBlocked') })
      })
      return
    }
    const failed = chatStore.messages[chatId]?.find((m) => m.id === messageId)
    if (!failed || failed.status !== 'failed') return

    const key = JSON.stringify([session(), chatId, messageId])
    if (retrying.has(key)) return
    retrying.add(key)
    const run = session()
    try {
      const via = await meshRoutes.sendRoute(chatId)
      if (
        run !== session() ||
        !chatStore.messages[chatId]?.includes(failed) ||
        failed.status !== 'failed'
      )
        return
      const txn = failed.delivery?.txnId ?? txnIdOf(chatId, messageId)
      const state = txn && txnState(chatId, txn)
      if (state && state.kind === 'pending') return
      if (state && state.kind === 'delivered')
        return await chatStore.retryMessage(chatId, messageId)
      if (via.kind === 'blocked') {
        await enqueue(via, '')
        return
      }
      if (via.kind === 'mesh' && (failed.type !== 'text' || !failed.text || failed.replyTo)) {
        appToast.error({ message: t('mesh.route.matrixOnly') })
        return
      }
      if (duplicateRisk(failed, via.kind === 'matrix')) {
        if (
          !(await confirmDuplicate(true)) ||
          run !== session() ||
          failed.status !== 'failed' ||
          !chatStore.messages[chatId]?.includes(failed)
        )
          return
        const latest = txn && txnState(chatId, txn)
        if (latest && latest.kind === 'pending') return
        if (latest && latest.kind === 'delivered')
          return await chatStore.retryMessage(chatId, messageId)
      }
      if (via.kind === 'matrix') return await chatStore.retryMessage(chatId, messageId)
      if ((await enqueue(via, failed.text)) && run === session()) {
        // Убрать и из постоянной очереди Matrix, иначе копия вернется при запуске.
        await chatStore.discardMessage(chatId, messageId)
      }
    } finally {
      retrying.delete(key)
    }
  }
  return { sendMessage, retryMessage, sendMeshDraft, replyToMessage }
}
