// Удаление своего поста из карточки: подтверждение → contentDelete-транзакция
// (post-deleter) → тост и колбэк владельцу. Вынесено из post-card.vue, чтобы
// tx-побочный эффект был тестируем отдельно от шаблона.

import { userErrorText } from '@/helpers/common/user-error'
import { ref } from 'vue'
import type { DialogOptions } from '@/services/dialog-types'
import { dialogs } from '@/services/dialogs'

import { appToast } from '@/services/toast/app-toast'
import { t } from '@/i18n'

import { usePostsStore } from '@/stores/posts-store'

import { deletePost } from './post-deleter'

const inFlight = new Set<string>()
export function usePostDelete(
  getPostId: () => string,
  onDeleted: (postId: string) => void,
  ask: (options: DialogOptions) => void = dialogs.confirm,
  allowed: () => boolean = () => true
) {
  const deleting = ref(false)
  const deleted = ref(false)

  async function doDelete(): Promise<void> {
    const postId = getPostId()
    const posts = usePostsStore()
    if (!allowed() || deleting.value || posts.isPostDeleted(postId) || inFlight.has(postId)) return
    inFlight.add(postId)
    deleting.value = true
    try {
      await deletePost(postId)
      if (!allowed() || getPostId() !== postId) return
      deleted.value = true
      // Прячем пост везде, а не только в этой карточке: `emit('deleted')`
      // никто не слушал, и он продолжал висеть в ленте и модалке (N12).
      posts.markDeleted(postId)
      appToast.success({ message: t('postCard.deleted') })
      onDeleted(postId)
    } catch (e) {
      if (allowed()) appToast.error({ message: userErrorText(e, t('postCard.deleteFailed')) })
    } finally {
      inFlight.delete(postId)
      deleting.value = false
    }
  }

  function confirmDelete(): void {
    const id = getPostId()
    ask({
      title: t('postCard.deleteConfirmTitle'),
      content: t('postCard.deleteConfirmText'),
      okText: t('postCard.deleteAction'),
      danger: true,
      cancelText: t('postCard.deleteCancel'),
      onOk: () => id === getPostId() && doDelete(),
    })
  }

  return { deleting, deleted, confirmDelete, doDelete }
}
