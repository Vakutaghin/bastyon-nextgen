import { describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import {
  form,
  inputEvent,
  root,
  reply,
  sendNewComment,
  savedDraft,
  uploadImage,
  commentsStore,
} from './comment-form-fixture'

const png = new File(['x'], 'one', { type: 'image/png' })
function deferred() {
  let finish!: (id: string) => void
  const result = new Promise<string>((resolve) => {
    finish = resolve
  })
  return { result, finish }
}

describe('Область действия формы', () => {
  it('отмена ответа и успешный ответ сохраняют черновик поста', async () => {
    const { api } = form()
    api.handleRootReplyInput(inputEvent('Для поста'))
    api.onReplyToFirstLevel(root)
    api.replyDraft.value = 'Для ветки'
    api.confirmCancelReply()
    expect(savedDraft()).toBe('Для поста')
    expect(api.replyDraft.value).toBe('Для поста')
    api.onReplyToSecondLevel(reply)
    api.replyDraft.value = 'Для ответа'
    await api.sendReply()
    expect(api.replyDraft.value).toBe('Для поста')
    expect(savedDraft()).toBe('Для поста')
  })

  it('незавершенное сжатие файлов не меняет новый ответ', async () => {
    const { api } = form()
    api.addReplyImages([png, png])
    expect(api.replyImagesProcessing.value).toBe(1)
    api.onReplyToFirstLevel(root)
    await vi.waitFor(() => expect(api.replyImagesProcessing.value).toBe(0))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(api.replyImages.value).toEqual([])
    expect(api.replyImagesProcessing.value).toBe(0)
  })

  it.each(['account', 'post', 'close', 'limit'] as const)(
    'после загрузки заново проверяется контекст %s',
    async (change) => {
      const scope = effectScope()
      const { api, currentUserAddress, postId, disableReason } = scope.run(() => form())!
      const upload = deferred()
      uploadImage.mockReturnValueOnce(upload.result)
      api.handleRootReplyInput(inputEvent('Только здесь'))
      api.addReplyImages([png, png])
      await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(2))
      const pending = api.sendReply()
      if (change === 'account') currentUserAddress.value = 'OTHER'
      if (change === 'post') postId.value = 'NEXT'
      if (change === 'close') scope.stop()
      if (change === 'limit') disableReason.value = { kind: 'banned', message: 'Недоступно' }
      upload.finish('https://img.test/one')
      await pending
      expect(sendNewComment).not.toHaveBeenCalled()
      if (change !== 'limit') expect(uploadImage).toHaveBeenCalledTimes(1)
      if (change === 'account' || change === 'post') expect(api.replyDraft.value).toBe('')
      expect(savedDraft()).toBe('Только здесь')
      scope.stop()
    }
  )

  it('вторая форма не отправляет повторно до завершения, новый текст сохраняется', async () => {
    const first = form().api
    first.handleRootReplyInput(inputEvent('Первый'))
    const second = form().api
    const send = deferred()
    sendNewComment.mockReturnValueOnce(send.result)
    const pending = first.sendReply()
    await second.sendReply()
    expect(sendNewComment).toHaveBeenCalledTimes(1)
    second.handleRootReplyInput(inputEvent('Следующий'))
    send.finish('accepted')
    await pending
    expect(savedDraft()).toBe('Следующий')
    expect(second.replySubmitting.value).toBe(false)
  })

  it('ошибка в предыдущем аккаунте не возвращает старый текст в новую форму', async () => {
    const { api, currentUserAddress } = form()
    api.handleRootReplyInput(inputEvent('Первый'))
    sendNewComment.mockRejectedValueOnce(new Error('offline'))
    const pending = api.sendReply()
    currentUserAddress.value = 'OTHER'
    api.handleRootReplyInput(inputEvent('Второй'))
    await pending
    expect(api.replyDraft.value).toBe('Второй')
    expect(savedDraft()).toBe('Первый')
    expect(commentsStore.removePending).toHaveBeenCalledWith('POST', expect.any(String))
  })
})
