// Нативная прокрутка вложенной области в диалоге ненадёжна в WebKit.
// Вызывается только для самой области чтения, без полей и кнопок внутри.
export function scrollReader(event: KeyboardEvent) {
  const body = event.currentTarget
  if (
    !(body instanceof HTMLElement) ||
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    (event.shiftKey && event.key !== ' ') ||
    body.scrollHeight <= body.clientHeight
  )
    return

  const page = Math.round(body.clientHeight * 0.9)
  const step: Record<string, number> = {
    ArrowUp: -40,
    ArrowDown: 40,
    PageUp: -page,
    PageDown: page,
    ' ': event.shiftKey ? -page : page,
    Home: -body.scrollHeight,
    End: body.scrollHeight,
  }
  const delta = step[event.key]
  if (typeof delta !== 'number') return
  event.preventDefault()
  body.scrollTop += delta
}
