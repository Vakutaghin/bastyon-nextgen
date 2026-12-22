// Экран блокировки находится непосредственно в body, выше всех окон в #ui-layers.
export function lockBackground(root: HTMLElement): () => void {
  const inerted = new Set<Element>()
  const apply = (): void => {
    for (const el of Array.from(document.body.children)) {
      if (el === root || el.hasAttribute('inert')) continue
      el.setAttribute('inert', '')
      inerted.add(el)
    }
  }
  apply()
  // Тост или окно, появившиеся под замком, тоже не должны ловить фокус.
  const observer = new MutationObserver(apply)
  observer.observe(document.body, { childList: true })
  return () => {
    observer.disconnect()
    for (const el of inerted) el.removeAttribute('inert')
    inerted.clear()
  }
}
