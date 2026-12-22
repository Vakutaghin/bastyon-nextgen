/** txid — 64 hex-символа. Числовой суррогатный id поста им не является. */
export function isTxid(value: string | null | undefined): value is string {
  return /^[0-9a-f]{64}$/i.test(value ?? '')
}
