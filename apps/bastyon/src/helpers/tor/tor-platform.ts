/** Tauri 1/2 detection: __TAURI__, __TAURI_INTERNALS__, __TAURI_METADATA__, or any __TAURI* key. */
export function isTauriEnv(): boolean {
  if (typeof window === 'undefined') return false
  if ('__TAURI__' in window) return true
  if ('__TAURI_INTERNALS__' in window) return true
  if ('__TAURI_METADATA__' in window) return true
  try {
    if (Object.keys(window).some((k) => k.startsWith('__TAURI'))) return true
  } catch {
    /* ignore */
  }
  return false
}
