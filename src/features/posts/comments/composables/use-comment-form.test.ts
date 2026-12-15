import {
  form,
  root,
  reply,
  sendNewComment,
  commentsStore,
  toast,
  notificationsStore,
  uploadImage,
} from './comment-form-fixture'
import { describe, it, expect, vi } from 'vitest'
import { UserError } from '@/helpers/common/user-error'
import {
  COMMENT_MAX_LENGTH,
  COMMENTS_ALREADY_SHOWN,
  COMMENTS_PAGE_SIZE,
} from '@/features/posts/comments/consts'

/** Файл-картинка с именем из трёх букв: адрес после загрузки — `https://img.test/<имя>`. */
const png = (name: string) => new File(['x'], name, { type: 'image/png' })

describe('картинки', () => {
  it('из одних картинок: грузятся, уходят адресами, pending с картинками', async () => {
    const { api } = form()
    api.openReplyToPost()
    await api.addReplyImages([png('aaa'), png('bbb')])
    await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(2))
    expect(api.hasReplyContent.value).toBe(true)
    await api.sendReply()
    expect(uploadImage).toHaveBeenCalledTimes(2)
    const urls = ['https://img.test/aaa', 'https://img.test/bbb']
    expect(sendNewComment).toHaveBeenCalledWith('POST', '', '', '', urls)
    expect(commentsStore.addPending).toHaveBeenCalledWith(
      expect.objectContaining({ message: '', images: urls })
    )
    // Форма закрыта — картинок в ней больше нет.
    expect(api.replyImages.value).toEqual([])
  })

  it('не картинки пропускаются, больше десяти — тост, лишние не добавляются', async () => {
    const { api } = form()
    const files = [new File(['x'], 'doc.pdf', { type: 'application/pdf' })]
    for (let i = 0; i < 11; i += 1) files.push(png(`i${String(i).padStart(2, '0')}`))
    await api.addReplyImages(files)
    await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(10))
    expect(api.replyImagesFull.value).toBe(true)
    expect(toast.error).toHaveBeenCalledWith({ message: 'postComposer.tooManyImages' })
  })

  it('загрузка не удалась: тост, ничего не уходит, форма с картинками остаётся', async () => {
    uploadImage.mockRejectedValueOnce(new Error('peertube_upload_500'))
    const { api } = form()
    api.onReplyToFirstLevel(root)
    api.replyDraft.value = 'смотри'
    await api.addReplyImages([png('aaa')])
    await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(1))
    await api.sendReply()
    expect(sendNewComment).not.toHaveBeenCalled()
    expect(commentsStore.addPending).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith({
      message: 'commentsMsg.imageUploadError',
      description: 'peertube_upload_500',
    })
    expect(api.replyDraft.value).toBe('смотри')
    expect(api.replyImages.value).toHaveLength(1)
    expect(api.replySubmitting.value).toBe(false)
    expect(api.replyUploading.value).toBe(false)
  })

  it('уже загруженная картинка второй раз не грузится', async () => {
    const { api } = form()
    api.openReplyToPost()
    await api.addReplyImages([png('aaa'), png('bbb')])
    await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(2))
    // Первая загрузилась, вторая — нет.
    uploadImage.mockImplementationOnce(async () => 'https://img.test/aaa')
    uploadImage.mockRejectedValueOnce(new Error('timeout'))
    await api.sendReply()
    expect(api.replyImages.value.map((i) => i.src)).toEqual([
      'https://img.test/aaa',
      'data:image/png;base64,bbb',
    ])
    await api.sendReply()
    expect(uploadImage).toHaveBeenCalledTimes(3)
    expect(uploadImage).toHaveBeenLastCalledWith('data:image/png;base64,bbb')
    expect(sendNewComment).toHaveBeenCalledWith('POST', '', '', '', [
      'https://img.test/aaa',
      'https://img.test/bbb',
    ])
  })

  it('с картинками не помещается в 2000 байт — тост, ничего не уходит', async () => {
    // 900 кириллических символов — 1800 байт, плюс адрес картинки.
    uploadImage.mockImplementationOnce(async () => `https://img.test/${'x'.repeat(200)}`)
    const { api } = form()
    api.openReplyToPost()
    api.replyDraft.value = 'ж'.repeat(900)
    await api.addReplyImages([png('aaa')])
    await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(1))
    await api.sendReply()
    expect(sendNewComment).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith({ message: 'commentsMsg.tooLongWithImages' })
    // Картинка осталась в форме уже адресом — убрать её или сократить текст.
    expect(api.replyImages.value[0]?.src).toMatch(/^https:/)
  })

  it('ошибка отправки: картинки возвращаются в форму адресами', async () => {
    sendNewComment.mockRejectedValueOnce(new UserError('node'))
    const { api } = form()
    api.onReplyToFirstLevel(root)
    await api.addReplyImages([png('aaa')])
    await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(1))
    await api.sendReply()
    expect(commentsStore.removePending).toHaveBeenCalled()
    expect(api.replyImages.value.map((i) => i.src)).toEqual(['https://img.test/aaa'])
  })

  it('пока грузилось, открыли ответ другому — не отправляется', async () => {
    let finish: (url: string) => void = () => {}
    uploadImage.mockImplementationOnce(() => new Promise<string>((r) => (finish = r)))
    const { api } = form()
    api.onReplyToFirstLevel(root)
    await api.addReplyImages([png('aaa')])
    await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(1))
    const sending = api.sendReply()
    await vi.waitFor(() => expect(api.replyUploading.value).toBe(true))
    // Пока грузится, картинку не убрать и новую не добавить.
    api.removeReplyImage(api.replyImages.value[0]!.id)
    expect(api.replyImages.value).toHaveLength(1)
    api.onReplyToFirstLevel({ ...(root as object), id: 'c2' } as never)
    finish('https://img.test/aaa')
    await sending
    expect(sendNewComment).not.toHaveBeenCalled()
    expect(api.replySubmitting.value).toBe(false)
  })

  it('смена цели и закрытие формы убирают картинки; закрытие с картинками переспрашивает', async () => {
    const { api } = form()
    api.onReplyToFirstLevel(root)
    await api.addReplyImages([png('aaa')])
    await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(1))
    api.requestCloseReply()
    expect(api.showCancelReplyModal.value).toBe(true)
    api.confirmCancelReply()
    expect(api.replyImages.value).toEqual([])

    api.onReplyToFirstLevel(root)
    await api.addReplyImages([png('bbb')])
    await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(1))
    api.onReplyToSecondLevel(reply)
    expect(api.replyImages.value).toEqual([])
  })

  it('вставка картинки из буфера прикладывает её, текст вставляется как обычно', async () => {
    const { api } = form()
    const preventDefault = vi.fn()
    const file = png('aaa')
    const paste = (items: unknown[]) =>
      ({ clipboardData: { items }, preventDefault }) as unknown as ClipboardEvent
    api.handleReplyPaste(paste([{ kind: 'string', type: 'text/plain', getAsFile: () => null }]))
    expect(preventDefault).not.toHaveBeenCalled()
    api.handleReplyPaste(paste([{ kind: 'file', type: 'image/png', getAsFile: () => file }]))
    expect(preventDefault).toHaveBeenCalled()
    await vi.waitFor(() => expect(api.replyImages.value).toHaveLength(1))
  })
})

describe('sendReply — parentid/answerid как в legacy (K4)', () => {
  it('ответ на ответ уходит с parentid = корень ветки, answerid = сам ответ', async () => {
    const { api, repliesExpanded } = form()
    api.onReplyToSecondLevel(reply)
    api.replyDraft.value = 'hi'
    await api.sendReply()
    expect(sendNewComment).toHaveBeenCalledWith('POST', 'c1', 'r1', 'hi', [])
    expect(commentsStore.addPending).toHaveBeenCalledWith(
      expect.objectContaining({ parentId: 'c1', answerId: 'r1', postId: 'POST' })
    )
    expect(repliesExpanded.value['c1']).toBe(true)
    expect(commentsStore.replacePendingId).toHaveBeenCalledWith(
      'POST',
      expect.stringMatching(/^local-/),
      'TXID'
    )
  })

  it('«ответить автору» на ответ: префикс @ник, parentid = корень', async () => {
    const { api } = form()
    api.onReplyToComment(reply)
    expect(api.replyDraft.value).toBe('@bob, ')
    api.replyDraft.value = '@bob, ok'
    await api.sendReply()
    expect(sendNewComment).toHaveBeenCalledWith('POST', 'c1', 'r1', '@bob, ok', [])
  })

  it('ответ на корневой комментарий: parentid = answerid = его id', async () => {
    const { api } = form()
    api.onReplyToFirstLevel(root)
    api.replyDraft.value = 'yo'
    await api.sendReply()
    expect(sendNewComment).toHaveBeenCalledWith('POST', 'c1', 'c1', 'yo', [])
    // В уведомлении об этом комментарии — «Вы ответили».
    expect(notificationsStore.markAnswered).toHaveBeenCalledWith('c1')
  })

  it('корневой комментарий к посту: parentid и answerid пустые', async () => {
    const { api } = form()
    api.openReplyToPost()
    api.replyDraft.value = 'root'
    await api.sendReply()
    expect(sendNewComment).toHaveBeenCalledWith('POST', '', '', 'root', [])
    expect(notificationsStore.markAnswered).not.toHaveBeenCalled()
  })

  it('ошибка отправки: pending снимается, черновик и цель возвращаются', async () => {
    sendNewComment.mockRejectedValueOnce(new UserError('node'))
    const { api } = form()
    api.onReplyToSecondLevel(reply)
    api.replyDraft.value = 'hi'
    await api.sendReply()
    expect(commentsStore.removePending).toHaveBeenCalled()
    expect(api.replyDraft.value).toBe('hi')
    expect(api.replyTarget.value).toEqual({ commentId: 'r1', parentId: 'c1', prefix: '' })
    expect(toast.error).toHaveBeenCalledWith({ message: 'node' })
    // Ответ не ушёл — и отметки нет.
    expect(notificationsStore.markAnswered).not.toHaveBeenCalled()
  })

  it('«ответить автору» корневого комментария: префикс @ник, parentid = answerid = его id', async () => {
    const { api } = form()
    api.onReplyToAuthorFirstLevel(root)
    expect(api.replyDraft.value).toBe('@alice, ')
    api.replyDraft.value = '@alice, да'
    await api.sendReply()
    expect(sendNewComment).toHaveBeenCalledWith('POST', 'c1', 'c1', '@alice, да', [])
  })
})

describe('sendReply — проверки перед отправкой', () => {
  it('пустой или из пробелов текст не отправляется', async () => {
    const { api } = form()
    api.openReplyToPost()
    api.replyDraft.value = '   \n '
    await api.sendReply()
    expect(sendNewComment).not.toHaveBeenCalled()
    expect(commentsStore.addPending).not.toHaveBeenCalled()
  })

  it('слишком длинный — тост «слишком длинно», ничего не уходит', async () => {
    const { api } = form()
    api.openReplyToPost()
    api.replyDraft.value = 'x'.repeat(COMMENT_MAX_LENGTH + 1)
    expect(api.rootLengthValid.value).toBe(false)
    expect(api.rootLengthHint.value?.isOver).toBe(true)
    await api.sendReply()
    expect(toast.error).toHaveBeenCalledWith({ message: 'commentsMsg.tooLong' })
    expect(sendNewComment).not.toHaveBeenCalled()
  })

  it('комментировать нельзя (бан, лимит…) — тост с причиной, ничего не уходит', async () => {
    const { api } = form({ disableReason: { kind: 'banned', message: 'Вы забанены' } })
    api.openReplyToPost()
    api.replyDraft.value = 'hi'
    await api.sendReply()
    expect(toast.error).toHaveBeenCalledWith({ message: 'Вы забанены' })
    expect(sendNewComment).not.toHaveBeenCalled()
    expect(api.replyDraft.value).toBe('hi')
  })

  it('повторная отправка, пока первая в пути, игнорируется', async () => {
    let finish!: (txid: string) => void
    sendNewComment.mockImplementationOnce(() => new Promise<string>((r) => (finish = r)))
    const { api } = form()
    api.openReplyToPost()
    api.replyDraft.value = 'раз'
    const first = api.sendReply()
    expect(api.replySubmitting.value).toBe(true)
    // Пока первая не завершилась, пользователь набрал и снова жмёт «отправить».
    api.replyDraft.value = 'два'
    await api.sendReply()
    finish('TX1')
    await first
    expect(sendNewComment).toHaveBeenCalledTimes(1)
    expect(api.replySubmitting.value).toBe(false)
  })
})

describe('sendReply — корневой комментарий', () => {
  it('раскрывает свёрнутый список и показывает минимум страницу', async () => {
    const ctx = form({ allComments: null, commentsCollapsed: true, visibleCommentsCount: 1 })
    ctx.api.openReplyToPost()
    ctx.api.replyDraft.value = 'hi'
    await ctx.api.sendReply()
    expect(ctx.allComments.value).toEqual([])
    expect(ctx.commentsCollapsed.value).toBe(false)
    expect(ctx.visibleCommentsCount.value).toBe(COMMENTS_ALREADY_SHOWN + COMMENTS_PAGE_SIZE)
    expect(ctx.emitComment).toHaveBeenCalledTimes(1)
    expect(ctx.refreshAllComments).toHaveBeenCalledTimes(1)
  })

  it('уже показанное больше страницы — счётчик не уменьшается', async () => {
    const ctx = form({ visibleCommentsCount: 100 })
    ctx.api.openReplyToPost()
    ctx.api.replyDraft.value = 'hi'
    await ctx.api.sendReply()
    expect(ctx.visibleCommentsCount.value).toBe(100)
  })

  it('форма закрывается сразу, до ответа ноды; успех — тост', async () => {
    let finish!: (txid: string) => void
    sendNewComment.mockImplementationOnce(() => new Promise<string>((r) => (finish = r)))
    const { api } = form()
    api.openReplyToPost()
    api.replyDraft.value = 'hi'
    const sending = api.sendReply()
    expect(api.replyTarget.value).toBeNull()
    expect(api.replyDraft.value).toBe('')
    finish('TX')
    await sending
    expect(toast.success).toHaveBeenCalledWith({ message: 'commentsMsg.sendSuccess' })
  })

  it('сбой обновления списка после отправки не превращает успех в ошибку', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { api } = form({ refreshAllComments: async () => Promise.reject(new Error('net')) })
    api.openReplyToPost()
    api.replyDraft.value = 'hi'
    await api.sendReply()
    expect(toast.success).toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('нода не вернула txid — временный id не подменяется', async () => {
    sendNewComment.mockResolvedValueOnce('')
    const { api } = form()
    api.openReplyToPost()
    api.replyDraft.value = 'hi'
    await api.sendReply()
    expect(commentsStore.replacePendingId).not.toHaveBeenCalled()
  })

  it('ответ на ветку не трогает список корневых и не перезапрашивает его', async () => {
    const ctx = form({ commentsCollapsed: true })
    ctx.api.onReplyToFirstLevel(root)
    ctx.api.replyDraft.value = 'hi'
    await ctx.api.sendReply()
    expect(ctx.commentsCollapsed.value).toBe(true)
    expect(ctx.refreshAllComments).not.toHaveBeenCalled()
  })

  it('ошибка из корневой формы без явной цели возвращает корневую форму и текст', async () => {
    sendNewComment.mockRejectedValueOnce('строка вместо Error')
    const { api } = form()
    // replyTarget === null — активна корневая форма-бар.
    api.replyDraft.value = 'текст'
    await api.sendReply()
    expect(api.replyTarget.value).toEqual({ commentId: 'root', parentId: '', prefix: '' })
    expect(api.replyDraft.value).toBe('текст')
    expect(toast.error).toHaveBeenCalledWith({ message: 'commentsMsg.sendError' })
  })
})
