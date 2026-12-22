// @vitest-environment node
// Стандартный Fetch из Node отклоняет даже пустой Uint8Array при 204/205/304.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changeTorRoute } from '@/helpers/tor/route-lifetime'
import { torFetch } from './request-tor'

const { invoke, record } = vi.hoisted(() => ({ invoke: vi.fn(), record: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('./request-debug', () => ({ recordTorRequest: record }))

const url = 'https://service.test/resource'
function reply(status = 200, text = '') {
  return {
    status,
    status_text: '',
    headers: [],
    final_url: url,
    used_tor: true,
    body_b64: btoa(text),
  }
}
const calls = (cmd: string) =>
  invoke.mock.calls.filter(([name]) => name === cmd).map(([, args]) => args)
afterEach(async () => {
  await vi.dynamicImportSettled()
})
beforeEach(() => {
  record.mockClear()
  invoke.mockReset().mockResolvedValue(reply())
})

describe('Fetch over Tor', () => {
  it('не передает в диагностику URL и ответ транспорта', async () => {
    invoke.mockRejectedValue(new Error('private-marker'))
    await expect(torFetch(url + '?q=private-marker')).rejects.toThrow('tor_fetch_failed')
    expect(record).toHaveBeenCalledWith(expect.any(Number), true)
    expect(JSON.stringify(record.mock.calls)).not.toContain('private-marker')
    expect(globalThis).not.toHaveProperty('__torDebug')
  })
  it('сохраняет таймаут и неизвестный исход без исходной ошибки', async () => {
    invoke.mockImplementation(async (cmd) => {
      if (cmd === 'tor_fetch') throw new DOMException('private-marker', 'TimeoutError')
    })
    await expect(torFetch(url)).rejects.toMatchObject({
      name: 'TimeoutError',
      message: 'tor_timeout',
      delivery: 'unknown',
    })
  })

  it.each([204, 205, 304])('%i без тела и повторов', async (status) => {
    invoke.mockResolvedValue(reply(status))
    const response = await torFetch(url, { method: 'DELETE' })
    expect(response.body).toBeNull()
    expect(response.status).toBe(status)
    expect(calls('tor_fetch')).toHaveLength(1)
    expect(record).toHaveBeenCalledOnce()
    expect(record.mock.calls[0]![1]).toBe(false)
  })
  it.each([200, 404, 503])('%i с пустым телом', async (status) => {
    invoke.mockResolvedValue(reply(status))
    const response = await torFetch(url)
    expect(response.body).not.toBeNull()
    expect(await response.text()).toBe('')
    expect(response.status).toBe(status)
  })
  it('HEAD игнорирует тело, ошибка преобразования не записывается как успех', async () => {
    invoke.mockResolvedValue({ ...reply(), body_b64: '???' })
    expect((await torFetch(url, { method: 'HEAD' })).body).toBeNull()
    await expect(torFetch(url)).rejects.toThrow()
    expect(record.mock.calls[1]![1]).toBeTruthy()
  })
  it('метод, байты, заголовки и redirect совпадают для Request и URL', async () => {
    const init: RequestInit = {
      method: 'POST',
      body: new Uint8Array([0, 200, 3]),
      headers: { 'X-First': '1' },
      redirect: 'manual',
    }
    const request = new Request(url, init)
    await torFetch(request)
    expect(request.bodyUsed).toBe(true)
    await torFetch(url, init)
    const [a, b] = calls('tor_fetch')
    expect(a.req).toEqual({ ...b.req, id: a.req.id })
    expect(a.req).toMatchObject({
      method: 'POST',
      headers: { 'x-first': '1' },
      body_b64: 'AMgD',
      no_redirect: true,
    })
    await expect(torFetch(request)).rejects.toThrow()
    expect(calls('tor_fetch')).toHaveLength(2)
  })
  it('переопределения заменяют исходные поля и сигнал', async () => {
    const controller = new AbortController()
    const req = new Request(url, {
      method: 'PUT',
      headers: { old: '1' },
      body: 'old',
      signal: controller.signal,
    })
    controller.abort()
    await expect(torFetch(req)).rejects.toMatchObject({ name: 'AbortError', delivery: 'not-sent' })
    await torFetch(req, { method: 'POST', headers: { fresh: '2' }, body: 'new', signal: null })
    expect(calls('tor_fetch')[0].req.headers).toEqual({
      fresh: '2',
      'content-type': 'text/plain;charset=UTF-8',
    })
    expect(calls('tor_fetch')[0].req.body_b64).toBe(btoa('new'))
  })
  it('final_url, clone, ручное получение 302 и запрет перехода', async () => {
    invoke.mockResolvedValue({ ...reply(), final_url: url + '/final' })
    const res = await torFetch(url)
    expect(res.url).toBe(url + '/final')
    expect(res.clone().redirected).toBe(true)
    invoke.mockResolvedValue({ ...reply(302), headers: [['Location', '/redirect']] })
    expect((await torFetch(url, { redirect: 'manual' })).status).toBe(302)
    await expect(torFetch(new Request(url, { redirect: 'error' }))).rejects.toThrow(TypeError)
    expect(calls('tor_fetch').map((c) => c.req.no_redirect)).toEqual([false, true, true])
  })
  it.each(['blob', 'form', 'route'])(
    'отмена во время чтения %s без передачи в Rust',
    async (kind) => {
      const controller = new AbortController()
      const blob = new Blob(['hello'])
      const form = new FormData()
      form.append('name', 'hello')
      const stop = () => (kind === 'route' ? changeTorRoute() : controller.abort())
      vi.spyOn(blob, 'arrayBuffer').mockImplementation(async () => {
        stop()
        return new ArrayBuffer(0)
      })
      const p = torFetch(url, {
        method: 'POST',
        body: kind === 'form' ? form : blob,
        signal: controller.signal,
      })
      if (kind === 'form') stop()
      await expect(p).rejects.toMatchObject({ name: 'AbortError', delivery: 'not-sent' })
      expect(invoke).not.toHaveBeenCalled()
    }
  )
  it('отмена по сигналу исходного Request после отправки, без повторов', async () => {
    const ctrl = new AbortController()
    invoke.mockImplementation(async (cmd) => {
      if (cmd === 'tor_fetch') ctrl.abort()
      return reply()
    })
    const request = new Request(url, { method: 'POST', body: 'data', signal: ctrl.signal })
    await expect(torFetch(request)).rejects.toMatchObject({
      name: 'AbortError',
      delivery: 'unknown',
    })
    const sends = calls('tor_fetch')
    expect(sends).toHaveLength(1)
    await vi.waitFor(() => expect(calls('tor_cancel')).toEqual([{ id: sends[0].req.id }]))
  })
  it('отмена во время регистрации освобождает поздний id', async () => {
    invoke.mockImplementation(async (cmd) => {
      if (cmd === 'tor_prepare') changeTorRoute()
    })
    await expect(torFetch(url)).rejects.toMatchObject({ delivery: 'not-sent' })
    await vi.waitFor(() => expect(calls('tor_cancel')).toEqual(calls('tor_prepare')))
    expect(calls('tor_fetch')).toHaveLength(0)
  })
  it('непрочитанный поток освобождает операцию через минуту', async () => {
    invoke.mockResolvedValue({ ...reply(200, 'first'), more: true })
    vi.useFakeTimers()
    try {
      const res = await torFetch(url)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(calls('tor_cancel')).toEqual(calls('tor_prepare'))
      expect(calls('tor_read_chunk')).toHaveLength(0)
      await expect(res.text()).rejects.toMatchObject({ name: 'AbortError' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('отмена во время записи части удаляет задание без HTTP', async () => {
    invoke.mockImplementation(async (cmd) => {
      if (cmd === 'tor_write_chunk') changeTorRoute()
    })
    const body = new Blob([new Uint8Array(400000)])
    await expect(torFetch(url, { method: 'POST', body })).rejects.toMatchObject({
      delivery: 'not-sent',
    })
    expect(calls('tor_write_chunk')).toHaveLength(1)
    expect(calls('tor_fetch')).toHaveLength(0)
    expect(calls('tor_cancel')).toEqual(calls('tor_prepare'))
  })

  it('крупный Blob проходит частями до единственного POST', async () => {
    const body = new Blob([new Uint8Array(600000).fill(87)])
    await torFetch(url, { method: 'POST', body })
    const parts = calls('tor_write_chunk').map((c) => atob(c.data))
    expect(parts.every((p) => p.length <= 192 * 1024)).toBe(true)
    expect(parts.join('') === 'W'.repeat(body.size)).toBe(true)
    expect(calls('tor_fetch')).toHaveLength(1)
    expect(calls('tor_fetch')[0].req.body_b64).toBeUndefined()
  })
  it('читает по требованию, освобождает при отмене и после EOF', async () => {
    invoke.mockImplementation(async (cmd) =>
      cmd === 'tor_fetch' ? { ...reply(200, 'a'), more: true } : reply(200, 'b')
    )
    const first = await torFetch(url)
    expect(calls('tor_read_chunk')).toHaveLength(0)
    expect(await first.text()).toBe('ab')
    const second = await torFetch(url)
    const third = await torFetch(url)
    await second.body!.cancel()
    changeTorRoute()
    await expect(third.text()).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(calls('tor_cancel')).toEqual(calls('tor_prepare').slice(1)))
    expect(calls('tor_read_chunk')).toHaveLength(1)
  })
})
