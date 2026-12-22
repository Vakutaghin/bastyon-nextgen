import { expect, it } from 'vitest'
import first from './verified-p8-pk.json'
import second from './verified-pl-px.json'
import { VERIFIED_ADDRESSES } from './verified-addresses'

it('списки проверенных адресов разбиты по префиксам, без повторов и потерь', () => {
  const addresses = [...first, ...second]
  expect(first.every((address) => address.slice(0, 2) <= 'PK')).toBe(true)
  expect(second.every((address) => address.slice(0, 2) > 'PK')).toBe(true)
  expect(addresses.every((address) => /^P[1-9A-HJ-NP-Za-km-z]{32,33}$/.test(address))).toBe(true)
  expect(VERIFIED_ADDRESSES.size).toBe(addresses.length)
  for (const address of addresses) expect(VERIFIED_ADDRESSES.has(address)).toBe(true)
})
