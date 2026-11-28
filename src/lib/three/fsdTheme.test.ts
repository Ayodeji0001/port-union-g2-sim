import { Schema } from 'effect'
import { describe, expect, it } from 'vitest'
import { CockpitLayoutSchema } from '$lib/domain/schema'
import { getFsdPalette, hexLuminance } from './fsdTheme'

describe('Tesla FSD v12 Cockpit Schema & High-Contrast Studio Palettes', () => {
  it('validates all 3 Tesla cockpit layout modes via Effect Schema', () => {
    const decode = Schema.decodeUnknownSync(CockpitLayoutSchema)
    expect(decode('split')).toBe('split')
    expect(decode('fsd')).toBe('fsd')
    expect(decode('map')).toBe('map')
    expect(() => decode('invalid')).toThrow()
  })

  it('enforces rich non-pale contrast in Tesla Day and Tesla Dark palettes with crisp near visibility', () => {
    const day = getFsdPalette(false)
    const dark = getFsdPalette(true)

    // Day asphalt MUST stay medium-dark slate (<= 0.42 luminance) so white lane lines & ceramic cars pop crisply!
    expect(hexLuminance(day.asphaltHex)).toBeLessThanOrEqual(0.42)
    expect(hexLuminance(day.groundHex)).toBeGreaterThanOrEqual(0.75)
    expect(hexLuminance(day.groundHex) - hexLuminance(day.asphaltHex)).toBeGreaterThan(0.35)
    // Traffic cars must contrast clearly against Day asphalt
    expect(hexLuminance(day.trafficBodyHex) - hexLuminance(day.asphaltHex)).toBeGreaterThan(0.45)
    // Linear fog must start far enough ahead (>= 75m) so immediate road & intersections are 100% razor sharp!
    expect(day.fogNear).toBeGreaterThanOrEqual(75)
    expect(dark.fogNear).toBeGreaterThanOrEqual(75)

    // Dark mode: obsidian ground darker than slate asphalt, brighter ceramic traffic cars
    expect(hexLuminance(dark.groundHex)).toBeLessThan(0.15)
    expect(hexLuminance(dark.asphaltHex)).toBeGreaterThan(hexLuminance(dark.groundHex))
    expect(hexLuminance(dark.trafficBodyHex) - hexLuminance(dark.asphaltHex)).toBeGreaterThan(0.3)
  })
})
