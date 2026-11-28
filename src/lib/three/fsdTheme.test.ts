import { Schema } from 'effect'
import { describe, expect, it } from 'vitest'
import { CockpitLayoutSchema } from '$lib/domain/schema'
import { getFsdPalette, hexLuminance } from './fsdTheme'

describe('Tesla FSD v12 Cockpit Schema & Minimalist Studio Palettes', () => {
  it('validates all 3 Tesla cockpit layout modes via Effect Schema', () => {
    const decode = Schema.decodeUnknownSync(CockpitLayoutSchema)
    expect(decode('split')).toBe('split')
    expect(decode('fsd')).toBe('fsd')
    expect(decode('map')).toBe('map')
    expect(() => decode('invalid')).toThrow()
  })

  it('maintains crisp luminance separation in Tesla Day and Tesla Dark palettes', () => {
    const day = getFsdPalette(false)
    const dark = getFsdPalette(true)

    // Day mode: alabaster ground must be brighter than matte road asphalt so lanes read effortlessly
    expect(hexLuminance(day.groundHex)).toBeGreaterThan(0.85)
    expect(hexLuminance(day.groundHex) - hexLuminance(day.asphaltHex)).toBeGreaterThan(0.1)
    expect(day.buildingOpacity).toBeGreaterThan(0.2)
    expect(day.buildingOpacity).toBeLessThan(0.5)

    // Dark mode: deep obsidian ground must be darker than asphalt lanes so roads pop at night
    expect(hexLuminance(dark.groundHex)).toBeLessThan(0.15)
    expect(hexLuminance(dark.asphaltHex)).toBeGreaterThan(hexLuminance(dark.groundHex))
    expect(dark.buildingOpacity).toBeGreaterThan(0.2)
    expect(dark.buildingOpacity).toBeLessThan(0.5)
  })
})
