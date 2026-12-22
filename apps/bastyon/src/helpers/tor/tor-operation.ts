/** id попадает в имена событий: только [A-Za-z0-9-] (Rust валидирует так же). */
export function generateOperationId(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
}
