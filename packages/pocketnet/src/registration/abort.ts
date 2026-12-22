// Chromium 89 and Safari 15 expose signal.aborted, without throwIfAborted().
export function checkActive(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
}
