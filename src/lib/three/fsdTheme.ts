/**
 * Calibrated Tesla FSD v12 Architectural Studio Palettes (High-Contrast Daylight & Night Obsidian).
 * Engineered so Day Mode NEVER washes out to pale white: rich medium-dark slate asphalt makes
 * white lane lines, amber centerlines, glowing blue FSD path, and satin ceramic cars POP crisply!
 */
export interface FsdPalette {
  readonly isDark: boolean
  readonly skyHex: number
  readonly fogHex: number
  readonly fogNear: number
  readonly fogFar: number
  readonly groundHex: number
  readonly sidewalkHex: number
  readonly asphaltHex: number
  readonly buildingHex: number
  readonly buildingOpacity: number
  readonly buildingEdgeHex: number
  readonly trafficBodyHex: number
  readonly trafficGlassHex: number
  readonly busBodyHex: number
  readonly poleHex: number
  readonly sunIntensity: number
  readonly hemiIntensity: number
  readonly hemiSkyHex: number
  readonly hemiGroundHex: number
  readonly exposure: number
  readonly lampBulbHex: number
  readonly fsdPathColor: string
}

export const TESLA_FSD_DAY: FsdPalette = {
  isDark: false,
  skyHex: 0xd8dfe8,
  fogHex: 0xd8dfe8,
  fogNear: 85,
  fogFar: 255,
  groundHex: 0xcad2de,
  sidewalkHex: 0xb1bcc9,
  asphaltHex: 0x4b5563,
  buildingHex: 0x9aa6b8,
  buildingOpacity: 0.62,
  buildingEdgeHex: 0x64748b,
  trafficBodyHex: 0xe2e8f0,
  trafficGlassHex: 0x1e293b,
  busBodyHex: 0xf1f5f9,
  poleHex: 0x526071,
  sunIntensity: 1.05,
  hemiIntensity: 0.68,
  hemiSkyHex: 0xffffff,
  hemiGroundHex: 0xb8c4d4,
  exposure: 0.94,
  lampBulbHex: 0xe2e8f0,
  fsdPathColor: '#2563eb',
}

export const TESLA_FSD_DARK: FsdPalette = {
  isDark: true,
  skyHex: 0x11151d,
  fogHex: 0x11151d,
  fogNear: 85,
  fogFar: 255,
  groundHex: 0x161c26,
  sidewalkHex: 0x222a38,
  asphaltHex: 0x2f3847,
  buildingHex: 0x2a3444,
  buildingOpacity: 0.56,
  buildingEdgeHex: 0x475569,
  trafficBodyHex: 0x8d99ad,
  trafficGlassHex: 0x0f172a,
  busBodyHex: 0x94a3b8,
  poleHex: 0x64748b,
  sunIntensity: 0.72,
  hemiIntensity: 0.58,
  hemiSkyHex: 0x93c5fd,
  hemiGroundHex: 0x0f172a,
  exposure: 0.96,
  lampBulbHex: 0xfde68a,
  fsdPathColor: '#3b82f6',
}

export function getFsdPalette(isDark: boolean): FsdPalette {
  return isDark ? TESLA_FSD_DARK : TESLA_FSD_DAY
}

/** Relative sRGB luminance (0..1) for automated contrast invariants */
export function hexLuminance(hex: number): number {
  const r = ((hex >> 16) & 0xff) / 255
  const g = ((hex >> 8) & 0xff) / 255
  const b = (hex & 0xff) / 255
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
