import { flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi } from 'vitest'
import { open, close, mocks, voice, voiceEvent, field } from './chat-room-fixture'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
describe('полоса ввода чата', () => {
  it('недописанное сообщение ждёт в своём чате; отправленное — стирается', async () => {
    let w = open('!a:host')
    await w.find('textarea').setValue('Встретимся в\nсубботу?')
    close()

    w = open('!b:host')
    expect(field(w).value).toBe('')
    await w.find('textarea').setValue('Ок')
    close()

    w = open('!a:host')
    expect(field(w).value).toBe('Встретимся в\nсубботу?')
    await w.find('textarea').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('send')).toEqual([['Встретимся в\nсубботу?']])
    expect(field(w).value).toBe('')
    expect(mocks.drafts).toEqual({ '!b:host': 'Ок' })
  })

  it('сообщение ушло — голосовой ввод выключен, хвост фразы в пустое поле не пишется', async () => {
    const w = open('!a:host', {}, { dictation: true })
    await flushPromises()
    const dictation = w.find('button[aria-label="Голосовой ввод"]')
    await dictation.trigger('click')
    await flushPromises()
    expect(voice.calls).toContain('asr_start')
    expect(dictation.attributes('aria-pressed')).toBe('true')

    voiceEvent('asr:partial', { seq: 0, text: 'Встретимся в субботу' })
    await flushPromises()
    expect(field(w).value).toBe('Встретимся в субботу')

    await w.find('textarea').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(w.emitted('send')).toEqual([['Встретимся в субботу']])
    expect(voice.calls).toContain('asr_cancel')
    expect(dictation.attributes('aria-pressed')).toBe('false')

    voiceEvent('asr:text', { seq: 0, text: 'Встретимся в субботу?' })
    voiceEvent('asr:partial', { seq: 1, text: 'И ещё' })
    await flushPromises()
    expect(field(w).value).toBe('')
  })

  it('узкая панель: пока в поле текст, голосовой ввод уступает место; идёт диктовка — виден', async () => {
    const width = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ width: 360 } as DOMRect)
    const w = open('!a:host', {}, { dictation: true })
    await flushPromises()
    const slot = () => w.get('[data-testid="dictation-slot"]').element as HTMLElement
    expect(slot().style.display).toBe('')

    await w.find('textarea').setValue('Привет')
    expect(slot().style.display).toBe('none')

    // Начали диктовать в пустое поле — дописывает в текст, кнопка остаётся.
    await w.find('textarea').setValue('')
    await w.find('button[aria-label="Голосовой ввод"]').trigger('click')
    await flushPromises()
    voiceEvent('asr:partial', { seq: 0, text: 'Встретимся' })
    await flushPromises()
    expect(field(w).value).toBe('Встретимся')
    expect(slot().style.display).toBe('')
    width.mockRestore()
  })

  it('широкая панель: голосовой ввод виден и с текстом', async () => {
    const width = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ width: 900 } as DOMRect)
    const w = open('!a:host', {}, { dictation: true })
    await flushPromises()
    await w.find('textarea').setValue('Привет')
    expect((w.get('[data-testid="dictation-slot"]').element as HTMLElement).style.display).toBe('')
    width.mockRestore()
  })

  it('в окне на компьютере курсор сразу в поле, на телефоне — нет', async () => {
    useMessengerUiStore().isOpen = true
    let w = open('!a:host')
    await flushPromises()
    expect(document.activeElement).not.toBe(field(w))
    close()

    w = open('!a:host', { focusOnOpen: true })
    await flushPromises()
    expect(document.activeElement).toBe(field(w))
  })

  it('у кнопки отправки — подсказка про Enter и Shift+Enter, клавиша на телефоне — «Отправить»', async () => {
    const w = open('!a:host')
    expect(w.find('textarea').attributes('enterkeyhint')).toBe('send')
    await w.find('textarea').setValue('Привет')
    expect(w.find('button[aria-label="Отправить сообщение"]').attributes('title')).toBe(
      'Enter — отправить, Shift+Enter — новая строка'
    )
  })

  it('пикер эмодзи закрывается щелчком мимо полосы ввода и клавишей Esc', async () => {
    const leaveChat = vi.fn()
    window.addEventListener('keydown', leaveChat)
    const w = open('!a:host')
    const toggle = w.find('button[aria-label="Открыть выбор эмодзи"]')

    const picker = () => w.find('[data-testid="emoji-grid"]').exists()
    await toggle.trigger('click')
    expect(picker()).toBe(true)
    // Щелчок по самому полю пикер не закрывает: эмодзи ставят по одному.
    w.find('textarea').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await flushPromises()
    expect(picker()).toBe(true)
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await flushPromises()
    expect(picker()).toBe(false)

    await toggle.trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(picker()).toBe(false)
    expect(leaveChat).not.toHaveBeenCalled()
    window.removeEventListener('keydown', leaveChat)
  })

  it('файл можно бросить на ленту сообщений; картинка, вставленная в поиск, не уходит', async () => {
    const w = open('!a:host')
    await flushPromises()
    const photo = new File(['x'], 'sea.jpg', { type: 'image/jpeg' })
    const withFiles = (type: string, key: 'dataTransfer' | 'clipboardData') => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, key, { value: { files: [photo], types: ['Files'] } })
      return event
    }

    // Мимо полосы ввода — на строку поиска над лентой.
    w.find('input[type="search"]').element.dispatchEvent(withFiles('drop', 'dataTransfer'))
    await flushPromises()
    expect(mocks.stageImage).toHaveBeenCalledWith('!a:host', photo, { name: 'sea.jpg' })

    w.find('input[type="search"]').element.dispatchEvent(withFiles('paste', 'clipboardData'))
    await flushPromises()
    expect(mocks.stageImage).toHaveBeenCalledTimes(1)

    w.find('textarea').element.dispatchEvent(withFiles('paste', 'clipboardData'))
    await flushPromises()
    expect(mocks.stageImage).toHaveBeenCalledTimes(2)
  })

  it('картинка через «Фото» уходит фото, через «Файл» — файлом (оригиналом)', async () => {
    const w = open('!a:host')
    await flushPromises()
    const photo = new File(['x'], 'sea.jpg', { type: 'image/jpeg' })
    const pick = async (input: Element) => {
      Object.defineProperty(input, 'files', { value: [photo], configurable: true })
      input.dispatchEvent(new Event('change'))
      await flushPromises()
    }
    const photoInput = w.find('input[type="file"][accept*="image/*"]').element
    const fileInput = w.findAll('input[type="file"]').find((i) => !i.attributes('accept'))!.element

    await pick(photoInput)
    expect(mocks.stageImage).toHaveBeenCalledWith('!a:host', photo, { name: 'sea.jpg' })
    expect(mocks.sendFile).not.toHaveBeenCalled()

    await pick(fileInput)
    expect(mocks.sendFile).toHaveBeenCalledWith('!a:host', photo, { name: 'sea.jpg' })
    expect(mocks.stageImage).toHaveBeenCalledTimes(1)
  })

  it('несколько фото: пузыри всех — сразу, уходят по очереди и в тот чат, где выбраны', async () => {
    const w = open('!a:host')
    await flushPromises()
    const log: string[] = []
    const finish: Array<() => void> = []
    mocks.stageImage.mockImplementation((_chat: string, file: File) => {
      log.push(`пузырь ${file.name}`)
      return () =>
        new Promise<void>((resolve) => {
          log.push(`отправка ${file.name}`)
          finish.push(resolve)
        })
    })
    const photos = ['1.jpg', '2.jpg', '3.jpg'].map(
      (name) => new File(['x'], name, { type: 'image/jpeg' })
    )
    const input = w.find('input[type="file"][accept*="image/*"]').element
    Object.defineProperty(input, 'files', { value: photos, configurable: true })
    input.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(log).toEqual(['пузырь 1.jpg', 'пузырь 2.jpg', 'пузырь 3.jpg', 'отправка 1.jpg'])

    // Пока первое грузится, открыли другой чат — остальные уходят туда, где выбраны.
    mocks.store.activeChatId = '!b:host'
    finish[0]!()
    await flushPromises()
    finish[1]!()
    await flushPromises()
    expect(log.slice(3)).toEqual(['отправка 1.jpg', 'отправка 2.jpg', 'отправка 3.jpg'])
    expect(mocks.stageImage.mock.calls.map((c) => c[0])).toEqual(['!a:host', '!a:host', '!a:host'])
    finish[2]!()
  })

  it('одно фото не ушло — следующие всё равно уходят', async () => {
    const w = open('!a:host')
    await flushPromises()
    const sent: string[] = []
    mocks.stageImage.mockImplementation((_chat: string, file: File) => async () => {
      if (file.name === '1.jpg') throw new Error('decode')
      sent.push(file.name)
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const photos = ['1.jpg', '2.jpg'].map((name) => new File(['x'], name, { type: 'image/jpeg' }))
    const input = w.find('input[type="file"][accept*="image/*"]').element
    Object.defineProperty(input, 'files', { value: photos, configurable: true })
    input.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(sent).toEqual(['2.jpg'])
  })

  it('кнопка «Сведения о приложении» — только в чате с поддержкой', async () => {
    mocks.store.getDirectPartnerAddress = () => 'PAlice'
    let w = open('!a:host')
    expect(w.findComponent({ name: 'SupportReportBar' }).exists()).toBe(false)
    close()

    mocks.store.getDirectPartnerAddress = () => 'PSupport'
    w = open('!support:host')
    expect(w.findComponent({ name: 'SupportReportBar' }).props('chatId')).toBe('!support:host')
  })
})
