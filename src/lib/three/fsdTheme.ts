/**
 * Pure Tesla FSD v12 Architectural Studio Palettes (Daylight Alabaster & Night Obsidian).
 * Keeps zero-clutter high contrast between matte ground, asphalt lanes, crisp markings,
 * ghosted buildings, ceramic-gray surrounding traffic, and the studio pearl-white hero vehicle.
 */
export interface FsdPalette {
  readonly isDark: boolean
  readonly skyHex: number
  readonly fogHex: number
  readonly fogDensity: number
  readonly groundHex: number
  readonly sidewalkHex: number
  readonly asphaltHex: number
  readonly buildingHex: number
  readonly buildingOpacity: number
  readonly buildingEdgeHex: number
  readonly trafficBodyHex: number
  readonly trafficGlassHex: number
  readonly busBodyHex: number
  readonly pedestrianHex: number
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
  skyHex: 0xe6ebf1,
  fogHex: 0xe6ebf1,
  fogDensity: 0.0062,
  groundHex: 0xeaeef3,
  sidewalkHex: 0xdbe0e8,
  asphaltHex: 0xb9c2ce,
  buildingHex: 0xcad2de,
  buildingOpacity: 0.34,
  buildingEdgeHex: 0x9aa6b8,
  trafficBodyHex: 0xc7cfd9,
  trafficGlassHex: 0x475569,
  busBodyHex: 0xdce2ea,
  pedestrianHex: 0x475569,
  poleHex: 0x8a95a5,
  sunIntensity: 1.85,
  hemiIntensity: 1.18,
  hemiSkyHex: 0xffffff,
  hemiGroundHex: 0xdbe2ec,
  exposure: 1.05,
  lampBulbHex: 0xcbd5e1,
  fsdPathColor: '#2563eb',
}

export const TESLA_FSD_DARK: FsdPalette = {
  isDark: true,
  skyHex: 0x13171f,
  fogHex: 0x13171f,
  fogDensity: 0.0068,
  groundHex: 0x171c25,
  sidewalkHex: 0x222936,
  asphaltHex: 0x2d3543,
  buildingHex: 0x2a3342,
  buildingOpacity: 0.38,
  buildingEdgeHex: 0x475569,
  trafficBodyHex: 0x6b778a,
  trafficGlassHex: 0x111827,
  busBodyHex: 0x7c889b,
  pedestrianHex: 0x94a3b8,
  poleHex: 0x64748b,
  sunIntensity: 0.65,
  hemiIntensity: 0.68,
  hemiSkyHex: 0x93c5fd,
  hemiGroundHex: 0x0f172a,
  exposure: 0.98,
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
