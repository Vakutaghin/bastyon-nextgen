import { expect, it, vi } from 'vitest'
import { dialogs, installDialogs, showCaptchaModal } from './dialogs'
import type { DialogOptions } from './dialog-types'

it('requires an installed design and forwards requests and results unchanged', async () => {
  const options: DialogOptions = { title: 'Confirm', onOk: vi.fn(), onCancel: vi.fn() }
  const captcha = { id: 'sample', img: '<svg/>' }
  expect(() => dialogs.confirm(options)).toThrow('Dialogs not installed')
  await expect(showCaptchaModal({ captcha })).rejects.toThrow('Dialogs not installed')
  expect(options.onOk).not.toHaveBeenCalled()

  const handle = { update: vi.fn(), destroy: vi.fn() }
  const solved = { ...captcha, done: true }
  const design = {
    confirm: vi.fn(() => handle),
    success: vi.fn(() => handle),
    error: vi.fn(() => handle),
    info: vi.fn(() => handle),
    warning: vi.fn(() => handle),
    showCaptchaModal: vi.fn(async () => solved),
  }
  installDialogs(design)
  expect(() => installDialogs(design)).toThrow('already installed')
  for (const kind of ['confirm', 'success', 'error', 'info', 'warning'] as const) {
    expect(dialogs[kind](options)).toBe(handle)
    expect(design[kind]).toHaveBeenCalledExactlyOnceWith(options)
  }
  expect(options.onOk).not.toHaveBeenCalled()
  await expect(showCaptchaModal({ captcha })).resolves.toBe(solved)
  expect(design.showCaptchaModal).toHaveBeenCalledExactlyOnceWith({ captcha })
})
