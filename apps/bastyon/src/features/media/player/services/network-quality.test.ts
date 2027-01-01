import { describe, it, expect, vi, afterEach } from 'vitest'
import { getNetworkMaxHeight, applyNetworkQualityCap } from './network-quality'

describe('getNetworkMaxHeight', () => {
  it('returns null when connection API is absent', () => {
    expect(getNetworkMaxHeight(undefined)).toBeNull()
    expect(getNetworkMaxHeight(null)).toBeNull()
  })

  it('caps to 480p when Save-Data is requested (regardless of effectiveType)', () => {
    expect(getNetworkMaxHeight({ saveData: true })).toBe(480)
    expect(getNetworkMaxHeight({ saveData: true, effectiveType: '4g' })).toBe(480)
  })

  it('caps to 240p on 2g / slow-2g', () => {
    expect(getNetworkMaxHeight({ effectiveType: 'slow-2g' })).toBe(240)
    expect(getNetworkMaxHeight({ effectiveType: '2g' })).toBe(240)
  })

  it('caps to 480p on 3g', () => {
    expect(getNetworkMaxHeight({ effectiveType: '3g' })).toBe(480)
  })

  it('does not cap on 4g or unknown effectiveType', () => {
    expect(getNetworkMaxHeight({ effectiveType: '4g' })).toBeNull()
    expect(getNetworkMaxHeight({ effectiveType: 'whatever' })).toBeNull()
    expect(getNetworkMaxHeight({})).toBeNull()
  })
})

afterEach(() => vi.unstubAllGlobals())
it('VP-14: в 3G разрешается 480p и для вертикального ролика', () => {
  vi.stubGlobal('navigator', { connection: { effectiveType: '3g' } })
  const hls = {
    levels: [
      { width: 144, height: 256 },
      { width: 240, height: 426 },
      { width: 480, height: 854 },
    ],
    autoLevelCapping: -1,
  }
  applyNetworkQualityCap(hls as never)
  expect(hls.autoLevelCapping).toBe(2)
})
