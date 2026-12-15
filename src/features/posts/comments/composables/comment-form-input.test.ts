import {
  form,
  savedDraft,
  inputEvent,
  keydown,
  root,
  reply,
  sendNewComment,
} from './comment-form-fixture'
import { useCommentForm } from './use-comment-form'
import { commentDraftKey } from './comment-draft-storage'
import { describe, it, expect, vi } from 'vitest'
import { nextTick, computed, ref } from 'vue'
import type { MentionUser } from '@/features/posts/comments/types'
import { UserError } from '@/helpers/common/user-error'

describe('черновик корневой формы', () => {
  it('восстанавливается при создании формы', () => {
    localStorage.setItem(commentDraftKey('ME', 'POST'), 'недописанное')
    const { api } = form()
    expect(api.replyDraft.value).toBe('недописанное')
    expect(api.isRootReplyActive.value).toBe(true)
  })

  it('ввод в корневую форму сохраняется, открытие формы к посту его возвращает', () => {
    const { api } = form()
    api.handleRootReplyInput(inputEvent('черновик'))
    expect(savedDraft()).toBe('черновик')
    api.onReplyToFirstLevel(root)
    expect(api.replyDraft.value).toBe('')
    api.openReplyToPost()
    expect(api.replyDraft.value).toBe('черновик')
  })

  it('пока открыт ответ на ветку, ввод в корневую форму игнорируется', () => {
    const { api } = form()
    api.onReplyToFirstLevel(root)
    api.replyDraft.value = 'ответ ветке'
    api.handleRootReplyInput(inputEvent('чужое'))
    expect(api.replyDraft.value).toBe('ответ ветке')
    expect(savedDraft()).toBeNull()
  })

  it('успешная отправка стирает черновик, неудачная — оставляет', async () => {
    const { api } = form()
    api.handleRootReplyInput(inputEvent('первый'))
    sendNewComment.mockRejectedValueOnce(new UserError('node'))
    await api.sendReply()
    expect(savedDraft()).toBe('первый')
    await api.sendReply()
    expect(savedDraft()).toBeNull()
  })

  it('подтверждённая отмена стирает черновик и закрывает форму', () => {
    const { api } = form()
    api.handleRootReplyInput(inputEvent('черновик'))
    api.confirmCancelReply()
    expect(savedDraft()).toBeNull()
    expect(api.replyTarget.value).toBeNull()
    expect(api.replyDraft.value).toBe('')
  })
})

describe('смена цели ответа', () => {
  it('ключ панели и признак открытой панели следуют за целью', () => {
    const { api } = form()
    expect(api.replyPanelKey.value).toBe('closed')
    api.onReplyToAuthorFirstLevel(root)
    expect(api.replyPanelKey.value).toBe('c1:author')
    expect(api.isReplyPanelOpen('c1')).toBe(true)
    expect(api.isReplyPanelOpen('r1')).toBe(false)
    expect(api.isRootReplyActive.value).toBe(false)
    api.onReplyToFirstLevel(root)
    expect(api.replyPanelKey.value).toBe('c1:empty')
  })

  it('повторное «ответить автору» не дублирует префикс, а дописывает его к тексту без префикса', () => {
    const { api } = form()
    api.onReplyToAuthorFirstLevel(root)
    api.replyDraft.value = '@alice, привет'
    api.onReplyToAuthorFirstLevel(root)
    expect(api.replyDraft.value).toBe('@alice, привет')

    api.onReplyToFirstLevel(root)
    expect(api.replyDraft.value).toBe('привет')
    api.onReplyToAuthorFirstLevel(root)
    expect(api.replyDraft.value).toBe('@alice, привет')
  })

  it('переход к другому комментарию начинает ответ с чистого листа', () => {
    const { api } = form()
    api.onReplyToFirstLevel(root)
    api.replyDraft.value = 'для c1'
    api.onReplyToSecondLevel(reply)
    expect(api.replyDraft.value).toBe('')
    api.replyDraft.value = 'для r1'
    api.onReplyToAuthorFirstLevel(root)
    expect(api.replyDraft.value).toBe('@alice, ')
  })

  it('у ответа без parentid корнем ветки считается он сам', async () => {
    const { api } = form()
    api.onReplyToSecondLevel({ id: 'x1', parentid: '', address: 'C', userprofile: {} } as never)
    api.replyDraft.value = 'hi'
    await api.sendReply()
    expect(sendNewComment).toHaveBeenCalledWith('POST', 'x1', 'x1', 'hi', [])
  })

  it('закрытие: только префикс или пусто — сразу, есть текст — переспрашивает', () => {
    const { api } = form()
    api.onReplyToAuthorFirstLevel(root)
    api.requestCloseReply()
    expect(api.replyTarget.value).toBeNull()
    expect(api.showCancelReplyModal.value).toBe(false)

    api.onReplyToFirstLevel(root)
    api.replyDraft.value = 'важный ответ'
    api.requestCloseReply()
    expect(api.showCancelReplyModal.value).toBe(true)
    expect(api.replyTarget.value).not.toBeNull()
    expect(api.replyDraft.value).toBe('важный ответ')
  })

  it('фокус на корневом баре при открытом ответе ветке переключает на корневую форму', () => {
    localStorage.setItem(commentDraftKey('ME', 'POST'), 'корневой черновик')
    const { api } = form()
    api.onReplyToFirstLevel(root)
    api.onRootBarFocus()
    expect(api.replyTarget.value).toEqual({ commentId: 'root', parentId: '', prefix: '' })
    expect(api.replyDraft.value).toBe('корневой черновик')
    // Уже в корневой форме — повторный фокус ничего не сбрасывает.
    api.replyDraft.value = 'дописываю'
    api.onRootBarFocus()
    expect(api.replyDraft.value).toBe('дописываю')
  })
})

describe('@-упоминания', () => {
  const users: MentionUser[] = [
    { address: 'A1', name: 'alice' },
    { address: 'A2', name: 'alex' },
    { address: 'A3', name: 'albert' },
  ]

  it('«@» перед курсором открывает список с запросом после него', () => {
    const { api } = form()
    api.handleReplyInput(inputEvent('привет @al'))
    expect(api.showMentionList.value).toBe(true)
    expect(api.mentionQuery.value).toBe('al')
    expect(api.mentionStartOffset.value).toBe(7)
    expect(api.mentionEndOffset.value).toBe(10)
  })

  it('учитывается позиция курсора, а не конец текста', () => {
    const { api } = form()
    api.handleReplyInput(inputEvent('@bo и дальше', 3))
    expect(api.mentionQuery.value).toBe('bo')
    expect(api.showMentionList.value).toBe(true)
  })

  it('пробел после «@…» или отсутствие «@» закрывают список', () => {
    const { api } = form()
    api.handleReplyInput(inputEvent('@al'))
    api.handleReplyInput(inputEvent('@al ice'))
    expect(api.showMentionList.value).toBe(false)
    api.handleReplyInput(inputEvent('@al'))
    api.handleReplyInput(inputEvent('без собаки'))
    expect(api.showMentionList.value).toBe(false)
    expect(api.mentionQuery.value).toBe('')
  })

  it('выбор подставляет «@ник » на место набранного и сохраняет текст после', async () => {
    const textarea = document.createElement('textarea')
    document.body.appendChild(textarea)
    const { api } = form({ rootTextarea: textarea })
    api.replyDraft.value = 'привет @al, как дела'
    api.handleReplyInput(inputEvent('привет @al, как дела', 10))
    api.selectMentionUser(users[0]!)
    expect(api.replyDraft.value).toBe('привет @alice , как дела')
    expect(api.showMentionList.value).toBe(false)
    expect(api.mentionQuery.value).toBe('')
    // В компоненте textarea связана v-model — повторяем это синхронно.
    textarea.value = api.replyDraft.value
    await nextTick()
    // Курсор — сразу за вставленным ником.
    expect(document.activeElement).toBe(textarea)
    expect(textarea.selectionStart).toBe('привет @alice '.length)
    textarea.remove()
  })

  it('стрелки двигают подсветку в границах списка, Enter выбирает, Escape закрывает', () => {
    const { api } = form({ mentionUsers: users })
    api.replyDraft.value = '@al'
    api.handleReplyInput(inputEvent('@al'))

    const down = keydown('ArrowDown')
    api.handleReplyKeydown(down.event)
    api.handleReplyKeydown(keydown('ArrowDown').event)
    api.handleReplyKeydown(keydown('ArrowDown').event)
    expect(api.mentionHighlightIndex.value).toBe(2)
    expect(down.preventDefault).toHaveBeenCalled()

    api.handleReplyKeydown(keydown('ArrowUp').event)
    api.handleReplyKeydown(keydown('ArrowUp').event)
    api.handleReplyKeydown(keydown('ArrowUp').event)
    expect(api.mentionHighlightIndex.value).toBe(0)

    api.handleReplyKeydown(keydown('ArrowDown').event)
    const enter = keydown('Enter')
    api.handleReplyKeydown(enter.event)
    expect(api.replyDraft.value).toBe('@alex ')
    expect(enter.preventDefault).toHaveBeenCalled()

    api.handleReplyInput(inputEvent('@alex @a'))
    const esc = keydown('Escape')
    api.handleReplyKeydown(esc.event)
    expect(api.showMentionList.value).toBe(false)
    expect(esc.preventDefault).toHaveBeenCalled()
  })

  it('подсвеченный пункт прокручивается в зону видимости списка', async () => {
    const list = document.createElement('div')
    Object.defineProperty(list, 'clientHeight', { value: 100 })
    const items = users.map(() => {
      const li = document.createElement('div')
      li.scrollIntoView = vi.fn()
      list.appendChild(li)
      return li
    })
    const repliesExpanded = ref<Record<string, boolean>>({})
    const api = useCommentForm({
      postId: ref('POST'),
      currentUserAddress: ref('ME'),
      composerDisableReason: ref(null),
      allComments: ref([]),
      visibleCommentsCount: ref(0),
      commentsCollapsed: ref(false),
      repliesExpanded,
      refreshAllComments: async () => {},
      emitComment: () => {},
      // Список корневой формы приходит компонентом (у него есть $el).
      rootMentionListRef: ref({ $el: list }),
      mentionListRef: ref(null),
      rootReplyTextareaRef: ref(null),
      replyTextareaRef: ref(null),
      filteredMentionUsers: computed(() => users),
    })
    api.handleReplyInput(inputEvent('@al'))
    api.handleReplyKeydown(keydown('ArrowDown').event)
    await vi.waitFor(() => expect(items[1]!.scrollIntoView).toHaveBeenCalled())
    expect(items[0]!.scrollIntoView).not.toHaveBeenCalled()
  })

  it('без открытого списка или без совпадений клавиши не перехватываются', () => {
    const { api } = form({ mentionUsers: [] })
    api.handleReplyInput(inputEvent('@zz'))
    const enter = keydown('Enter')
    api.handleReplyKeydown(enter.event)
    expect(enter.preventDefault).not.toHaveBeenCalled()
    expect(api.showMentionList.value).toBe(true)
  })
})

describe('Ctrl/Cmd+Enter', () => {
  it('отправляет ответ, если есть текст и открыта форма', async () => {
    const { api } = form()
    api.onReplyToFirstLevel(root)
    api.replyDraft.value = 'быстро'
    const ev = keydown('Enter', { ctrlKey: true })
    api.handleReplyKeydown(ev.event)
    expect(ev.preventDefault).toHaveBeenCalled()
    await vi.waitFor(() =>
      expect(sendNewComment).toHaveBeenCalledWith('POST', 'c1', 'c1', 'быстро', [])
    )
  })

  it('повторная отправка с клавиатуры без выхода из поля', async () => {
    const { api } = form()
    api.onRootBarFocus()
    api.handleRootReplyInput(inputEvent('Один'))
    await api.sendReply()
    api.handleRootReplyInput(inputEvent('Два'))
    api.handleReplyKeydown(keydown('Enter', { ctrlKey: true }).event)
    await vi.waitFor(() => expect(sendNewComment).toHaveBeenCalledTimes(2))
  })

  it('с пустым текстом или без открытой формы ничего не отправляет', () => {
    const { api } = form()
    api.replyDraft.value = 'текст без цели'
    api.handleReplyKeydown(keydown('Enter', { metaKey: true }).event)
    api.onReplyToFirstLevel(root)
    api.replyDraft.value = '  '
    api.handleReplyKeydown(keydown('Enter', { metaKey: true }).event)
    expect(sendNewComment).not.toHaveBeenCalled()
  })
})

describe('эмодзи в корневую форму', () => {
  it('вставляется на место выделения и сохраняется в черновик', async () => {
    const textarea = document.createElement('textarea')
    document.body.appendChild(textarea)
    textarea.value = 'привет мир'
    textarea.setSelectionRange(7, 10)
    const { api } = form({ rootTextarea: textarea })
    api.replyDraft.value = 'привет мир'
    api.insertRootEmoji('🙂')
    expect(api.replyDraft.value).toBe('привет 🙂')
    expect(savedDraft()).toBe('привет 🙂')
    await nextTick()
    expect(document.activeElement).toBe(textarea)
    textarea.remove()
  })

  it('без textarea — дописывается в конец', () => {
    const { api } = form()
    api.replyDraft.value = 'ок'
    api.insertRootEmoji('👍')
    expect(api.replyDraft.value).toBe('ок👍')
  })

  it('при открытом ответе ветке вставляется, но в черновик поста не пишется', () => {
    const { api } = form()
    api.onReplyToFirstLevel(root)
    api.insertRootEmoji('👍')
    expect(api.replyDraft.value).toBe('👍')
    expect(savedDraft()).toBeNull()
  })
})
