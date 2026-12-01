import { describe, expect, it } from 'vitest'
import { hexToOklch, lightnessOf, oklchToHex, withLightness } from '../color'

describe('color', () => {
  it('round-trips hex through OKLCH', () => {
    for (const hex of ['#ffffff', '#000000', '#1b1b1d', '#f7efdc', '#2a63e6']) {
      const [l, c, h] = hexToOklch(hex)
      expect(oklchToHex(l, c, h)).toBe(hex)
    }
  })
  it('changes lightness monotonically', () => {
    expect(lightnessOf(withLightness('#1b1b1d', 0.1))).toBeLessThan(lightnessOf(withLightness('#1b1b1d', 0.3)))
  })
})
