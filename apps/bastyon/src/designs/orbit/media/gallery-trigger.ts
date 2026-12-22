// В WebKit кнопка не получает фокус при клике мышью. Ставим его до
// монтирования диалога, чтобы при закрытии он вернулся на нужный кадр.
export function focusPhoto(event: MouseEvent) {
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
}
