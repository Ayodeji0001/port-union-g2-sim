import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PORT_UNION_BUILDINGS, PORT_UNION_ROADS } from '$lib/data/portUnionWorld'
import type { CoordTuple, G2Route } from '$lib/domain/schema'
import {
  computeRoadSlopePitchRad,
  computeRouteRoadFurniture,
  computeSafeFireHydrantPlacements,
  computeSafeStreetLampPlacements,
  computeSafeTreePlacements,
  getElevationAtXZ,
  getKingstonTtcBusShelterPlacement,
  getPlazaDrivewayPoints,
  lngLatToWorldXZ,
  PLAZA_DRIVEWAY_WIDTH_M,
} from './worldLayout'

export { computeRoadSlopePitchRad, getElevationAtXZ, lngLatToWorldXZ }

function loadTiledTexture(
  loader: THREE.TextureLoader,
  url: string,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
): THREE.Texture {
  const tex = loader.load(url)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = 4
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Normalize geometry to non-indexed with position/normal/uv for safe mergeGeometries */
function prepForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone()
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  const posCount = g.getAttribute('position').count
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(posCount * 2), 2))
  }
  // Strip any stray attributes (e.g. color) so all geometries match cleanly
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key)
    }
  }
  return g
}

function safeMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null
  const prepped = geos.map(prepForMerge)
  for (const g of geos) g.dispose()
  const merged = mergeGeometries(prepped, false)
  for (const p of prepped) p.dispose()
  return merged
}

/** Crisp high-resolution Ontario road surface markings + subtle realistic wheel-track wear */
function createRoadMarkingsTexture(lanes: number): THREE.CanvasTexture {
  const w = 512
  const h = 1024
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, w, h)

    // Subtle realistic dark tire-wear tracks in each driving lane
    const trackGrad = (cx: number, spread: number) => {
      const grad = ctx.createLinearGradient(cx - spread, 0, cx + spread, 0)
      grad.addColorStop(0, 'rgba(15, 23, 42, 0)')
      grad.addColorStop(0.5, 'rgba(15, 23, 42, 0.22)')
      grad.addColorStop(1, 'rgba(15, 23, 42, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(cx - spread, 0, spread * 2, h)
    }

    if (lanes >= 4) {
      for (const laneCenter of [w * 0.13, w * 0.37, w * 0.63, w * 0.87]) {
        trackGrad(laneCenter - 16, 14)
        trackGrad(laneCenter + 16, 14)
      }
    } else {
      for (const laneCenter of [w * 0.26, w * 0.74]) {
        trackGrad(laneCenter - 26, 20)
        trackGrad(laneCenter + 26, 20)
      }
    }

    // Crisp weathered white outer shoulder lines
    ctx.fillStyle = 'rgba(241, 245, 249, 0.90)'
    ctx.fillRect(14, 0, 8, h)
    ctx.fillRect(w - 22, 0, 8, h)

    if (lanes >= 4) {
      // Double solid yellow Ontario arterial centerline (Sheppard Ave E / Kingston Rd)
      ctx.fillStyle = 'rgba(245, 192, 24, 0.96)'
      ctx.fillRect(w / 2 - 11, 0, 8, h)
      ctx.fillRect(w / 2 + 3, 0, 8, h)

      // Crisp dashed white lane dividers (3m paint, 6m gap)
      ctx.fillStyle = 'rgba(241, 245, 249, 0.94)'
      const dashCount = 4
      const seg = h / dashCount
      for (let i = 0; i < dashCount; i++) {
        ctx.fillRect(w * 0.25 - 4, i * seg + 30, 8, seg * 0.4)
        ctx.fillRect(w * 0.75 - 4, i * seg + 30, 8, seg * 0.4)
      }
    } else {
      // 2-lane collector/residential street: dashed yellow centerline
      ctx.fillStyle = 'rgba(245, 192, 24, 0.88)'
      const dashCount = 4
      const seg = h / dashCount
      for (let i = 0; i < dashCount; i++) {
        ctx.fillRect(w / 2 - 4, i * seg + 34, 8, seg * 0.38)
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** True Octagonal Ontario STOP sign & Regulatory MAXIMUM 40/60 signs */
function createSignCanvasTexture(kind: 'stop' | 'max40' | 'max60'): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, size, size)
    if (kind === 'stop') {
      const drawOctagon = (inset: number) => {
        const s = size - inset * 2
        const cut = s * 0.293
        const x0 = inset
        const y0 = inset
        const x1 = size - inset
        const y1 = size - inset
        ctx.beginPath()
        ctx.moveTo(x0 + cut, y0)
        ctx.lineTo(x1 - cut, y0)
        ctx.lineTo(x1, y0 + cut)
        ctx.lineTo(x1, y1 - cut)
        ctx.lineTo(x1 - cut, y1)
        ctx.lineTo(x0 + cut, y1)
        ctx.lineTo(x0, y1 - cut)
        ctx.lineTo(x0, y0 + cut)
        ctx.closePath()
      }
      drawOctagon(4)
      ctx.fillStyle = '#c81e1e'
      ctx.fill()
      drawOctagon(16)
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 10
      ctx.stroke()

      ctx.fillStyle = '#ffffff'
      ctx.font = '900 72px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('STOP', size / 2, size / 2 + 4)
    } else {
      ctx.fillStyle = '#f8fafc'
      ctx.fillRect(0, 0, size, size)
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 14
      ctx.strokeRect(12, 12, size - 24, size - 24)
      ctx.fillStyle = '#0f172a'
      ctx.font = '800 32px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('MAXIMUM', size / 2, 62)
      ctx.font = '900 108px Inter, system-ui, sans-serif'
      ctx.fillText(kind === 'max40' ? '40' : '60', size / 2, 165)
      ctx.font = '700 28px Inter, system-ui, sans-serif'
      ctx.fillText('km/h', size / 2, 222)
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Authentic Ontario red/white "ALL WAY" rectangular sub-plaque mounted under 4-way STOP signs */
function createAllWayPlaqueTexture(): THREE.CanvasTexture {
  const w = 256
  const h = 96
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#c81e1e'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 8
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.fillStyle = '#ffffff'
    ctx.font = '900 44px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('ALL WAY', w / 2, h / 2 + 2)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Realistic Scarborough architectural facades (weathered brick/stone + dark reflective recessed glass + shadow sills) */
function createArchitecturalFacadeTexture(
  palette: 'red-brick' | 'tan-brick' | 'slate-siding' | 'plaza',
): THREE.CanvasTexture {
  const w = 512
  const h = 512
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    // 1. Rich realistic wall masonry / siding base with micro-variation
    const baseColors = {
      'red-brick': ['#7c3d30', '#6d3428', '#8a4738', '#5e2c22'],
      'tan-brick': ['#9b856b', '#8e785f', '#a89278', '#7e6a53'],
      'slate-siding': ['#646b75', '#5a616b', '#707782', '#505760'],
      plaza: ['#c4bdb2', '#b8b0a4', '#cfc8bd', '#a8a095'],
    }[palette]

    ctx.fillStyle = baseColors[0]
    ctx.fillRect(0, 0, w, h)

    if (palette === 'red-brick' || palette === 'tan-brick') {
      // Running-bond brick courses with subtle mortar lines & organic tonal variation
      const bh = 16
      const bw = 38
      for (let row = 0; row < h / bh; row++) {
        const y = row * bh
        const offset = (row % 2) * (bw / 2)
        for (let col = -1; col <= w / bw + 1; col++) {
          const x = col * bw + offset
          const hash = ((row * 31 + col * 17) & 3) as 0 | 1 | 2 | 3
          ctx.fillStyle = baseColors[hash]
          ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2)
        }
        // Subtle weathered mortar shadow
        ctx.fillStyle = 'rgba(30, 24, 20, 0.22)'
        ctx.fillRect(0, y, w, 1.5)
      }
    } else if (palette === 'slate-siding') {
      for (let y = 0; y < h; y += 22) {
        ctx.fillStyle = y % 44 === 0 ? baseColors[0] : baseColors[1]
        ctx.fillRect(0, y, w, 20)
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)'
        ctx.fillRect(0, y + 20, w, 2)
      }
    } else {
      // Commercial stucco / architectural precast concrete panels
      for (let x = 0; x < w; x += 64) {
        ctx.fillStyle = x % 128 === 0 ? baseColors[0] : baseColors[2]
        ctx.fillRect(x, 0, 62, h)
        ctx.fillStyle = 'rgba(40, 38, 35, 0.25)'
        ctx.fillRect(x + 62, 0, 2, h)
      }
      // Subtle weathered concrete noise speckles
      for (let i = 0; i < 650; i++) {
        const nx = (i * 97) % w
        const ny = (i * 53) % h
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.04)'
        ctx.fillRect(nx, ny, 4, 3)
      }
    }

    // Top soffit/eave drop shadow (adds huge architectural depth!)
    const eaveGrad = ctx.createLinearGradient(0, 0, 0, 56)
    eaveGrad.addColorStop(0, 'rgba(15, 23, 42, 0.62)')
    eaveGrad.addColorStop(1, 'rgba(15, 23, 42, 0)')
    ctx.fillStyle = eaveGrad
    ctx.fillRect(0, 0, w, 56)

    // Ground foundation plinth darkening
    const baseGrad = ctx.createLinearGradient(0, h - 48, 0, h)
    baseGrad.addColorStop(0, 'rgba(20, 24, 30, 0)')
    baseGrad.addColorStop(1, 'rgba(20, 24, 30, 0.55)')
    ctx.fillStyle = baseGrad
    ctx.fillRect(0, h - 48, w, 48)

    if (palette === 'plaza') {
      // Dark architectural bronze roofline fascia band at TOP (maps cleanly to top of 5m plaza wall!)
      ctx.fillStyle = '#252a33'
      ctx.fillRect(0, 0, w, 128)
      ctx.fillStyle = '#3b4352'
      ctx.fillRect(0, 122, w, 8)
      // Subtle stucco upper parapet wall band
      ctx.fillStyle = '#bfb8ac'
      ctx.fillRect(0, 130, w, 90)

      // Realistic dark aluminum-framed commercial storefront windows along GROUND FLOOR (bottom half!)
      for (let x = 20; x < w - 20; x += 120) {
        ctx.fillStyle = '#181c22'
        ctx.fillRect(x - 4, 240, 102, 244)
        const glassGrad = ctx.createLinearGradient(x, 244, x + 94, 480)
        glassGrad.addColorStop(0, '#1e293b')
        glassGrad.addColorStop(0.42, '#334155')
        glassGrad.addColorStop(0.58, '#1e242b')
        glassGrad.addColorStop(1, '#2d2822')
        ctx.fillStyle = glassGrad
        ctx.fillRect(x, 244, 94, 236)
        // Subtle sky reflection diagonal streak
        ctx.fillStyle = 'rgba(186, 230, 253, 0.14)'
        ctx.beginPath()
        ctx.moveTo(x + 8, 244)
        ctx.lineTo(x + 34, 244)
        ctx.lineTo(x + 12, 410)
        ctx.lineTo(x, 410)
        ctx.closePath()
        ctx.fill()
        // Vertical & transom mullions
        ctx.fillStyle = '#181c22'
        ctx.fillRect(x + 45, 244, 4, 236)
        ctx.fillRect(x, 304, 94, 4)
      }
      // Concrete ground sidewalk curb base
      ctx.fillStyle = '#8b8780'
      ctx.fillRect(0, 484, w, 28)
    } else {
      // Authentic Scarborough residential windows: muted stone sill, recessed dark reflective glass, blinds
      const rows = [78, 286]
      const cols = [46, 198, 356]
      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        for (let cIdx = 0; cIdx < cols.length; cIdx++) {
          const cx = cols[cIdx]
          const ry = rows[rIdx]
          const winW = 72
          const winH = 104

          // Recessed brick/shadow lintel & stone sill
          ctx.fillStyle = 'rgba(15, 18, 24, 0.5)'
          ctx.fillRect(cx - 4, ry - 8, winW + 8, 8)
          ctx.fillStyle = '#b7b1a6'
          ctx.fillRect(cx - 6, ry + winH, winW + 12, 9)

          // Muted dark bronze/charcoal window frame (NOT garish neon white!)
          ctx.fillStyle = '#2d333b'
          ctx.fillRect(cx - 3, ry - 3, winW + 6, winH + 6)

          // Dark realistic glass with subtle interior curtains/blinds & sky reflection
          const g = ctx.createLinearGradient(cx, ry, cx, ry + winH)
          const warmRoom = (rIdx + cIdx) % 3 === 0
          g.addColorStop(0, '#1c2636')
          g.addColorStop(0.45, warmRoom ? '#3f3932' : '#263447')
          g.addColorStop(1, '#141b26')
          ctx.fillStyle = g
          ctx.fillRect(cx, ry, winW, winH)

          // Subtle horizontal Venetian blind hint in top half
          ctx.fillStyle = 'rgba(215, 220, 228, 0.16)'
          ctx.fillRect(cx + 2, ry + 2, winW - 4, 34)

          // Thin dark mullion divider
          ctx.fillStyle = '#2d333b'
          ctx.fillRect(cx + winW / 2 - 2, ry, 4, winH)
          ctx.fillRect(cx, ry + winH * 0.52, winW, 3)
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Realistic architectural DriveTest Centre fascia sign at 91 Rylander Blvd */
function createDriveTestSignTexture(): THREE.CanvasTexture {
  const w = 1024
  const h = 192
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#1e242c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#0f766e'
    ctx.fillRect(0, h - 14, w, 14)

    // Ontario DriveTest emblem + clean architectural lettering
    ctx.fillStyle = '#f8fafc'
    ctx.font = '800 66px Inter, system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText('DriveTest', 48, 86)

    ctx.fillStyle = '#38bdf8'
    ctx.font = '700 34px Inter, system-ui, sans-serif'
    ctx.fillText('TORONTO PORT UNION  ·  91 RYLANDER BLVD', 376, 92)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Organic natural Ontario leaf canopy texture for photorealistic sunlit tree crowns */
function createFoliageTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#5c7849'
    ctx.fillRect(0, 0, size, size)
    const greens = ['#486339', '#5a7846', '#6e8c53', '#3d5431', '#7d995c', '#506b3f']
    for (let i = 0; i < 520; i++) {
      const lx = (i * 73 + (i % 7) * 19) % size
      const ly = (i * 41 + (i % 11) * 13) % size
      const r = 5 + (i % 8)
      ctx.fillStyle = greens[i % greens.length]
      ctx.beginPath()
      ctx.ellipse(lx, ly, r * 1.25, r * 0.75, (i * 0.7) % Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Build an organic multi-lobe Ontario oak/maple tree canopy (replaces cartoon spheres!) */
function createOrganicCrownGeometry(): THREE.BufferGeometry {
  const lobes: { x: number; y: number; z: number; rx: number; ry: number; rz: number }[] = [
    { x: 0, y: 0.35, z: 0, rx: 1.9, ry: 1.55, rz: 1.85 },
    { x: 1.25, y: -0.1, z: 0.7, rx: 1.45, ry: 1.2, rz: 1.4 },
    { x: -1.3, y: 0.05, z: 0.6, rx: 1.5, ry: 1.25, rz: 1.35 },
    { x: 0.45, y: 0.1, z: -1.25, rx: 1.4, ry: 1.2, rz: 1.45 },
    { x: -0.75, y: 0.85, z: -0.45, rx: 1.35, ry: 1.15, rz: 1.3 },
    { x: 0.65, y: 0.95, z: 0.35, rx: 1.25, ry: 1.1, rz: 1.2 },
  ]
  const parts: THREE.BufferGeometry[] = []
  for (let idx = 0; idx < lobes.length; idx++) {
    const l = lobes[idx]
    const g = new THREE.IcosahedronGeometry(1, 1)
    const pos = g.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i)
      const vy = pos.getY(i)
      const vz = pos.getZ(i)
      // Deterministic organic leaf-clump perturbation
      const wobble = 0.86 + 0.24 * Math.sin(vx * 5.3 + idx) * Math.cos(vz * 4.7 - vy * 3.1)
      pos.setXYZ(i, vx * l.rx * wobble + l.x, vy * l.ry * wobble + l.y, vz * l.rz * wobble + l.z)
    }
    g.computeVertexNormals()
    parts.push(g)
  }
  return safeMerge(parts) ?? new THREE.IcosahedronGeometry(2.0, 1)
}

/** Painted white Ontario pavement arrow texture (Straight, Right Turn, Left Turn) */
function createLaneArrowTexture(kind: 'straight' | 'right' | 'left'): THREE.CanvasTexture {
  const w = 256
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(241, 245, 249, 0.9)'
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.9)'
    ctx.lineWidth = 26
    ctx.lineCap = 'butt'
    ctx.lineJoin = 'miter'

    if (kind === 'straight') {
      ctx.fillRect(114, 72, 28, 168)
      ctx.beginPath()
      ctx.moveTo(128, 16)
      ctx.lineTo(182, 92)
      ctx.lineTo(74, 92)
      ctx.closePath()
      ctx.fill()
    } else if (kind === 'right') {
      ctx.beginPath()
      ctx.moveTo(96, 236)
      ctx.lineTo(96, 128)
      ctx.quadraticCurveTo(96, 86, 148, 86)
      ctx.lineTo(176, 86)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(226, 86)
      ctx.lineTo(162, 42)
      ctx.lineTo(162, 130)
      ctx.closePath()
      ctx.fill()
    } else {
      ctx.beginPath()
      ctx.moveTo(160, 236)
      ctx.lineTo(160, 128)
      ctx.quadraticCurveTo(160, 86, 108, 86)
      ctx.lineTo(80, 86)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(30, 86)
      ctx.lineTo(94, 42)
      ctx.lineTo(94, 130)
      ctx.closePath()
      ctx.fill()
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Build a continuous 3D road ribbon mesh along [x,z] polyline points with accurate world-space UVs */
export function buildRoadRibbonGeometry(
  pts: readonly (readonly [number, number])[],
  width: number,
  yOffset: number,
  uvTileLengthM: number,
): THREE.BufferGeometry | null {
  if (pts.length < 2) return null

  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const halfW = width / 2
  let cumLen = 0

  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i]
    if (i > 0) {
      cumLen += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1])
    }

    let tx = 0
    let tz = 0
    if (i > 0) {
      const dx = x - pts[i - 1][0]
      const dz = z - pts[i - 1][1]
      const l = Math.hypot(dx, dz) || 1
      tx += dx / l
      tz += dz / l
    }
    if (i < pts.length - 1) {
      const dx = pts[i + 1][0] - x
      const dz = pts[i + 1][1] - z
      const l = Math.hypot(dx, dz) || 1
      tx += dx / l
      tz += dz / l
    }
    const tl = Math.hypot(tx, tz) || 1
    tx /= tl
    tz /= tl

    const rx = -tz
    const rz = tx
    const y = getElevationAtXZ(x, z) + yOffset

    positions.push(x - rx * halfW, y, z - rz * halfW)
    positions.push(x + rx * halfW, y, z + rz * halfW)

    normals.push(0, 1, 0, 0, 1, 0)
    uvs.push(0, cumLen / uvTileLengthM)
    uvs.push(1, cumLen / uvTileLengthM)

    if (i > 0) {
      const base = (i - 1) * 2
      indices.push(base, base + 1, base + 2)
      indices.push(base + 1, base + 3, base + 2)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return geo
}

/** Create a subtle gradient-faded Forza/FSD AR lane-guidance strip texture */
function createGuidanceStripTexture(): THREE.CanvasTexture {
  const w = 128
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, w, h)
    // Soft glowing edges + subtle crisp center directional chevron
    const sideGrad = ctx.createLinearGradient(0, 0, w, 0)
    sideGrad.addColorStop(0, 'rgba(56, 189, 248, 0)')
    sideGrad.addColorStop(0.18, 'rgba(56, 189, 248, 0.34)')
    sideGrad.addColorStop(0.5, 'rgba(125, 211, 252, 0.22)')
    sideGrad.addColorStop(0.82, 'rgba(56, 189, 248, 0.34)')
    sideGrad.addColorStop(1, 'rgba(56, 189, 248, 0)')
    ctx.fillStyle = sideGrad
    ctx.fillRect(0, 0, w, h)

    // Subtle crisp forward chevron
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)'
    ctx.lineWidth = 8
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(32, 160)
    ctx.lineTo(64, 112)
    ctx.lineTo(96, 160)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export interface BuiltWorldHandles {
  readonly root: THREE.Group
  readonly trafficLights: {
    readonly redMat: THREE.MeshBasicMaterial
    readonly amberMat: THREE.MeshBasicMaterial
    readonly greenMat: THREE.MeshBasicMaterial
  }[]
  readonly streetLampBulbMat: THREE.MeshBasicMaterial
  readonly setRoutePolyline: (route: G2Route, rightLanePoints: readonly CoordTuple[]) => void
  readonly updateAheadGuidance: (playerDistM: number) => void
}

export function buildPortUnion3DWorld(scene: THREE.Scene): BuiltWorldHandles {
  const root = new THREE.Group()
  const loader = new THREE.TextureLoader()

  // 1. Ground Terrain Plane (Real Poly Haven Photographed Grass/Ground PBR — muted realistic Ontario grass)
  const grassDiff = loadTiledTexture(
    loader,
    '/assets/textures/aerial_grass_rock_diff.jpg',
    95,
    95,
    true,
  )
  const grassNor = loadTiledTexture(
    loader,
    '/assets/textures/aerial_grass_rock_nor.jpg',
    95,
    95,
    false,
  )
  const grassRough = loadTiledTexture(
    loader,
    '/assets/textures/aerial_grass_rock_rough.jpg',
    95,
    95,
    false,
  )
  const groundMat = new THREE.MeshStandardMaterial({
    map: grassDiff,
    normalMap: grassNor,
    roughnessMap: grassRough,
    roughness: 0.96,
    color: 0x9ab088,
  })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.set(60, -0.06, -260)
  ground.receiveShadow = true
  root.add(ground)

  // 2. Real Photographed Poly Haven PBR Asphalt + Concrete Sidewalk Materials
  const asphaltDiff = loadTiledTexture(loader, '/assets/textures/asphalt_02_diff.jpg', 1, 1, true)
  const asphaltNor = loadTiledTexture(loader, '/assets/textures/asphalt_02_nor.jpg', 1, 1, false)
  const asphaltRough = loadTiledTexture(
    loader,
    '/assets/textures/asphalt_02_rough.jpg',
    1,
    1,
    false,
  )
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltDiff,
    normalMap: asphaltNor,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: asphaltRough,
    roughness: 0.82,
    metalness: 0.06,
    color: 0x4b515c,
  })

  const concreteDiff = loadTiledTexture(
    loader,
    '/assets/textures/concrete_pavement_diff.jpg',
    2,
    1,
    true,
  )
  const concreteNor = loadTiledTexture(
    loader,
    '/assets/textures/concrete_pavement_nor.jpg',
    2,
    1,
    false,
  )
  const concreteRough = loadTiledTexture(
    loader,
    '/assets/textures/concrete_pavement_rough.jpg',
    2,
    1,
    false,
  )
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: concreteDiff,
    normalMap: concreteNor,
    roughnessMap: concreteRough,
    roughness: 0.9,
    color: 0xc9cdd3,
  })

  const markings2Mat = new THREE.MeshStandardMaterial({
    map: createRoadMarkingsTexture(2),
    transparent: true,
    roughness: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
  const markings4Mat = new THREE.MeshStandardMaterial({
    map: createRoadMarkingsTexture(4),
    transparent: true,
    roughness: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })

  // 3. MERGE ALL 80 Real Port Union OSM Streets into ONLY 4 Draw Calls! (240 -> 4!)
  const sidewalkGeos: THREE.BufferGeometry[] = []
  const asphaltGeos: THREE.BufferGeometry[] = []
  const markings2Geos: THREE.BufferGeometry[] = []
  const markings4Geos: THREE.BufferGeometry[] = []

  for (const road of PORT_UNION_ROADS) {
    const swGeo = buildRoadRibbonGeometry(road.pts, road.width + 4.2, -0.01, 10)
    if (swGeo) sidewalkGeos.push(swGeo)

    const rdGeo = buildRoadRibbonGeometry(road.pts, road.width, 0.02, 12)
    if (rdGeo) asphaltGeos.push(rdGeo)

    const mkGeo = buildRoadRibbonGeometry(road.pts, road.width, 0.044, 22)
    if (mkGeo) {
      if (road.lanes >= 4) markings4Geos.push(mkGeo)
      else markings2Geos.push(mkGeo)
    }
  }

  // Also merge 91 Rylander Plaza Paved Lot (with matching 12m PBR asphalt UV tiling!) + Exit Driveway
  const plazaLotGeo = new THREE.PlaneGeometry(145, 78)
  const lotUv = plazaLotGeo.getAttribute('uv')
  for (let i = 0; i < lotUv.count; i++) {
    lotUv.setXY(i, lotUv.getX(i) * (145 / 12), lotUv.getY(i) * (78 / 12))
  }
  plazaLotGeo.rotateX(-Math.PI / 2)
  plazaLotGeo.translate(10, 0.015, 2)
  asphaltGeos.push(plazaLotGeo)

  const plazaDriveGeo = buildRoadRibbonGeometry(
    getPlazaDrivewayPoints(),
    PLAZA_DRIVEWAY_WIDTH_M,
    0.026,
    10,
  )
  if (plazaDriveGeo) asphaltGeos.push(plazaDriveGeo)

  const mergedSidewalks = safeMerge(sidewalkGeos)
  if (mergedSidewalks) {
    const m = new THREE.Mesh(mergedSidewalks, sidewalkMat)
    m.receiveShadow = true
    root.add(m)
  }
  const mergedAsphalt = safeMerge(asphaltGeos)
  if (mergedAsphalt) {
    const m = new THREE.Mesh(mergedAsphalt, asphaltMat)
    m.receiveShadow = true
    root.add(m)
  }
  const mergedMark2 = safeMerge(markings2Geos)
  if (mergedMark2) {
    const m = new THREE.Mesh(mergedMark2, markings2Mat)
    m.receiveShadow = true
    root.add(m)
  }
  const mergedMark4 = safeMerge(markings4Geos)
  if (mergedMark4) {
    const m = new THREE.Mesh(mergedMark4, markings4Mat)
    m.receiveShadow = true
    root.add(m)
  }

  // Compute exact route-derived crosswalks, STOP bars, signs, signals, arrows & intersection pads
  const furniture = computeRouteRoadFurniture()

  // 3b. MERGED Clean Asphalt Intersection Junction Pads (sits above lane stripes 0.044, below crosswalks 0.056!)
  const padGeos: THREE.BufferGeometry[] = []
  for (const pad of furniture.intersectionPads) {
    const g = new THREE.CircleGeometry(pad.radius, 18)
    const uv = g.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (pad.radius / 6), uv.getY(i) * (pad.radius / 6))
    }
    g.rotateX(-Math.PI / 2)
    g.translate(pad.x, getElevationAtXZ(pad.x, pad.z) + 0.049, pad.z)
    padGeos.push(g)
  }
  const mergedPads = safeMerge(padGeos)
  if (mergedPads) {
    const m = new THREE.Mesh(mergedPads, asphaltMat)
    m.receiveShadow = true
    root.add(m)
  }

  // 4. MERGED Yellow DriveTest Parking Stalls (aligned cleanly around the (0,0) start/finish bay!)
  const yellowGeos: THREE.BufferGeometry[] = []
  // Front-facing DriveTest examination bays flanking & framing (0,0)
  for (let i = -5; i <= 6; i++) {
    const lineX = -1.65 + i * 3.3
    const g = new THREE.PlaneGeometry(0.14, 5.6)
    g.rotateX(-Math.PI / 2)
    g.translate(lineX, 0.042, 0.4)
    yellowGeos.push(g)
  }
  // Rear stop-line across examination bay row
  const bayBackLine = new THREE.PlaneGeometry(36.4, 0.16)
  bayBackLine.rotateX(-Math.PI / 2)
  bayBackLine.translate(0, 0.042, 3.2)
  yellowGeos.push(bayBackLine)

  // East & West flanking visitor rows well clear of the exit driveway
  for (let i = 0; i < 8; i++) {
    const bayZ = -20 + i * 3.2
    const g = new THREE.PlaneGeometry(5.6, 0.14)
    g.rotateX(-Math.PI / 2)
    g.translate(22, 0.042, bayZ)
    yellowGeos.push(g)
  }
  const mergedYellow = safeMerge(yellowGeos)
  if (mergedYellow) {
    const m = new THREE.Mesh(
      mergedYellow,
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72 }),
    )
    m.receiveShadow = true
    root.add(m)
  }

  // 5. MERGED Bold White Ontario STOP Bars + Zebra Crosswalks (100% route-derived!)
  const whitePaintGeos: THREE.BufferGeometry[] = []
  const tmpMat4 = new THREE.Matrix4()
  const tmpQuat = new THREE.Quaternion()
  const tmpPos = new THREE.Vector3()
  const tmpScale = new THREE.Vector3(1, 1, 1)

  for (const cw of furniture.crosswalks) {
    const cy = getElevationAtXZ(cw.x, cw.z) + 0.056
    const rotY = -(cw.bearingDeg * Math.PI) / 180
    tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY)
    tmpPos.set(cw.x, cy, cw.z)
    tmpMat4.compose(tmpPos, tmpQuat, tmpScale)

    // Bold white Ontario STOP bar across the approaching right half, 2.5m behind the crosswalk
    const stopBar = new THREE.PlaneGeometry(cw.roadWidth * 0.44, 0.56)
    stopBar.rotateX(-Math.PI / 2)
    stopBar.translate(cw.roadWidth * 0.24, 0, 2.5)
    stopBar.applyMatrix4(tmpMat4)
    whitePaintGeos.push(stopBar)

    const stripeCount = Math.max(5, Math.floor(cw.roadWidth / 1.15))
    const step = (cw.roadWidth - 1.2) / stripeCount
    for (let i = 0; i <= stripeCount; i++) {
      const sx = -(cw.roadWidth - 1.2) / 2 + i * step
      const stripe = new THREE.PlaneGeometry(0.5, 2.35)
      stripe.rotateX(-Math.PI / 2)
      stripe.translate(sx, 0, 0)
      stripe.applyMatrix4(tmpMat4)
      whitePaintGeos.push(stripe)
    }
  }
  const mergedWhitePaint = safeMerge(whitePaintGeos)
  if (mergedWhitePaint) {
    const m = new THREE.Mesh(
      mergedWhitePaint,
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 }),
    )
    m.receiveShadow = true
    root.add(m)
  }

  // Painted Intersection Directional Lane Arrows (Straight / Right / Left)
  const arrowMats = {
    straight: new THREE.MeshStandardMaterial({
      map: createLaneArrowTexture('straight'),
      transparent: true,
      roughness: 0.72,
      depthWrite: false,
    }),
    right: new THREE.MeshStandardMaterial({
      map: createLaneArrowTexture('right'),
      transparent: true,
      roughness: 0.72,
      depthWrite: false,
    }),
    left: new THREE.MeshStandardMaterial({
      map: createLaneArrowTexture('left'),
      transparent: true,
      roughness: 0.72,
      depthWrite: false,
    }),
  }
  for (const ar of furniture.arrows) {
    const ay = getElevationAtXZ(ar.x, ar.z) + 0.058
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.6), arrowMats[ar.kind])
    mesh.rotation.x = -Math.PI / 2
    mesh.rotation.z = -(ar.bearingDeg * Math.PI) / 180
    mesh.position.set(ar.x, ay, ar.z)
    mesh.receiveShadow = true
    root.add(mesh)
  }

  // 6. MERGED Real Port Union 3D Buildings (701 OSM Footprints -> 5 Merged Draw Calls + Sloped Shingle Roofs!)
  const brickNor = loadTiledTexture(loader, '/assets/textures/red_brick_nor.jpg', 0.14, 0.14, false)
  const brickRough = loadTiledTexture(
    loader,
    '/assets/textures/red_brick_rough.jpg',
    0.14,
    0.14,
    false,
  )

  const makeFacadeMat = (
    palette: 'red-brick' | 'tan-brick' | 'slate-siding' | 'plaza',
    repeatX: number,
    repeatY: number,
    useBrickPBR: boolean,
    flipY = true,
  ) => {
    const tex = createArchitecturalFacadeTexture(palette)
    tex.flipY = flipY
    tex.repeat.set(repeatX, repeatY)
    return new THREE.MeshStandardMaterial({
      map: tex,
      normalMap: useBrickPBR ? brickNor : null,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: useBrickPBR ? brickRough : null,
      roughness: 0.86,
      metalness: 0.04,
    })
  }

  const redBrickMat = makeFacadeMat('red-brick', 0.085, 0.125, true, true)
  const tanBrickMat = makeFacadeMat('tan-brick', 0.085, 0.125, true, true)
  const slateMat = makeFacadeMat('slate-siding', 0.08, 0.12, false, true)
  const plazaMat = makeFacadeMat('plaza', 0.06, 0.195, false, false)
  const roofCharcoalMat = new THREE.MeshStandardMaterial({
    color: 0x2f3540,
    roughness: 0.92,
    metalness: 0.04,
  })
  const roofBrownMat = new THREE.MeshStandardMaterial({
    color: 0x453a34,
    roughness: 0.93,
    metalness: 0.03,
  })
  const roofSlateMat = new THREE.MeshStandardMaterial({
    color: 0x3b4450,
    roughness: 0.9,
    metalness: 0.05,
  })

  const redBrickGeos: THREE.BufferGeometry[] = []
  const tanBrickGeos: THREE.BufferGeometry[] = []
  const slateGeos: THREE.BufferGeometry[] = []
  const plazaGeos: THREE.BufferGeometry[] = []
  const roofCharcoalGeos: THREE.BufferGeometry[] = []
  const roofBrownGeos: THREE.BufferGeometry[] = []
  const roofSlateGeos: THREE.BufferGeometry[] = []

  for (let bIdx = 0; bIdx < PORT_UNION_BUILDINGS.length; bIdx++) {
    const b = PORT_UNION_BUILDINGS[bIdx]
    if (b.ring.length < 3) continue
    const shape = new THREE.Shape()
    shape.moveTo(b.ring[0][0], -b.ring[0][1])
    for (let i = 1; i < b.ring.length; i++) {
      shape.lineTo(b.ring[i][0], -b.ring[i][1])
    }
    shape.closePath()

    const cx = b.ring[0][0]
    const cz = b.ring[0][1]
    const baseY = getElevationAtXZ(cx, cz)
    // Natural Scarborough suburban height variation (+/- 0.75m on houses)
    const height = b.kind === 'plaza' ? b.height : b.height + (((bIdx * 13) % 7) - 3) * 0.25

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: false,
    })
    extrude.rotateX(-Math.PI / 2)
    extrude.translate(0, baseY, 0)

    if (b.kind === 'plaza') {
      plazaGeos.push(extrude)
      const cap = new THREE.ShapeGeometry(shape)
      cap.rotateX(-Math.PI / 2)
      cap.translate(0, baseY + height + 0.06, 0)
      roofCharcoalGeos.push(cap)
    } else {
      const bucket = bIdx % 3 === 0 ? redBrickGeos : bIdx % 3 === 1 ? tanBrickGeos : slateGeos
      bucket.push(extrude)

      const roofCap = new THREE.ExtrudeGeometry(shape, {
        depth: 0.45,
        bevelEnabled: false,
      })
      roofCap.rotateX(-Math.PI / 2)
      roofCap.translate(0, baseY + height + 0.02, 0)
      const rBucket =
        bIdx % 3 === 0 ? roofCharcoalGeos : bIdx % 3 === 1 ? roofBrownGeos : roofSlateGeos
      rBucket.push(roofCap)
    }
  }

  const addMergedBuildingMesh = (
    geos: THREE.BufferGeometry[],
    mat: THREE.Material,
    castShadow: boolean,
  ) => {
    const merged = safeMerge(geos)
    if (!merged) return
    const mesh = new THREE.Mesh(merged, mat)
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    root.add(mesh)
  }
  addMergedBuildingMesh(redBrickGeos, redBrickMat, true)
  addMergedBuildingMesh(tanBrickGeos, tanBrickMat, true)
  addMergedBuildingMesh(slateGeos, slateMat, true)
  addMergedBuildingMesh(plazaGeos, plazaMat, true)
  addMergedBuildingMesh(roofCharcoalGeos, roofCharcoalMat, true)
  addMergedBuildingMesh(roofBrownGeos, roofBrownMat, true)
  addMergedBuildingMesh(roofSlateGeos, roofSlateMat, true)

  // Architectural "DriveTest · Toronto Port Union · 91 Rylander Blvd" Fascia Signboard mounted flush outside North Plaza wall!
  const dtSignMat = new THREE.MeshStandardMaterial({
    map: createDriveTestSignTexture(),
    roughness: 0.38,
    metalness: 0.12,
  })
  const dtSignMesh = new THREE.Mesh(new THREE.BoxGeometry(16.5, 2.2, 0.35), dtSignMat)
  dtSignMesh.position.set(24.4, 4.75, -54.8)
  dtSignMesh.rotation.y = 0.281
  dtSignMesh.castShadow = true
  root.add(dtSignMesh)

  // 6b. Iconic Scarborough Red Fire Hydrants along curbs (1 InstancedMesh draw call!)
  const hydrants = computeSafeFireHydrantPlacements()
  if (hydrants.length > 0) {
    const hydBody = new THREE.CylinderGeometry(0.14, 0.16, 0.78, 8)
    hydBody.translate(0, 0.39, 0)
    const hydCap = new THREE.SphereGeometry(0.15, 8, 6)
    hydCap.translate(0, 0.78, 0)
    const hydNozzle = new THREE.CylinderGeometry(0.055, 0.055, 0.36, 6)
    hydNozzle.rotateZ(Math.PI / 2)
    hydNozzle.translate(0, 0.54, 0)
    const hydGeo = safeMerge([hydBody, hydCap, hydNozzle])
    if (hydGeo) {
      const hydMat = new THREE.MeshStandardMaterial({
        color: 0xc81e1e,
        roughness: 0.42,
        metalness: 0.25,
      })
      const hydInst = new THREE.InstancedMesh(hydGeo, hydMat, hydrants.length)
      hydInst.castShadow = true
      const hDummy = new THREE.Object3D()
      for (let i = 0; i < hydrants.length; i++) {
        const [hx, hz] = hydrants[i]
        hDummy.position.set(hx, getElevationAtXZ(hx, hz), hz)
        hDummy.rotation.set(0, (i * 1.1) % Math.PI, 0)
        hDummy.scale.set(1, 1, 1)
        hDummy.updateMatrix()
        hydInst.setMatrixAt(i, hDummy.matrix)
      }
      root.add(hydInst)
    }
  }

  // 6c. Glass-and-Steel Toronto TTC Bus Shelter on Kingston Rd (where TTC 86 Bus pauses!)
  const shelter = getKingstonTtcBusShelterPlacement()
  const shelterGroup = new THREE.Group()
  shelterGroup.position.set(shelter.x, getElevationAtXZ(shelter.x, shelter.z), shelter.z)
  shelterGroup.rotation.y = -(shelter.bearingDeg * Math.PI) / 180
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.65,
    roughness: 0.32,
  })
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.36,
    roughness: 0.08,
    metalness: 0.15,
  })
  const ttcRedMat = new THREE.MeshStandardMaterial({ color: 0xc81e24, roughness: 0.35 })
  const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 4.2), frameMat)
  roofMesh.position.set(0, 2.55, 0)
  roofMesh.castShadow = true
  shelterGroup.add(roofMesh)
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.22, 4.24), ttcRedMat)
  fascia.position.set(0, 2.66, 0)
  shelterGroup.add(fascia)
  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.25, 3.8), glassMat)
  backGlass.position.set(0.75, 1.25, 0)
  shelterGroup.add(backGlass)
  for (const pz of [-1.95, 1.95]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.55, 0.1), frameMat)
    post.position.set(0.75, 1.275, pz)
    shelterGroup.add(post)
    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.55, 0.1), frameMat)
    frontPost.position.set(-0.75, 1.275, pz)
    shelterGroup.add(frontPost)
  }
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 2.6), frameMat)
  bench.position.set(0.42, 0.48, 0)
  shelterGroup.add(bench)
  root.add(shelterGroup)

  // 7. Photorealistic Multi-Lobe Organic Ontario Boulevard Trees (strictly clear of ALL roads, sidewalks & driveways!)
  const treeCoords = computeSafeTreePlacements()
  const maxTrees = treeCoords.length
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.32, 3.6, 7)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x46362b, roughness: 0.96 })
  const crownGeo = createOrganicCrownGeometry()
  const crownMat = new THREE.MeshStandardMaterial({
    map: createFoliageTexture(),
    roughness: 0.92,
    metalness: 0.02,
  })

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees)
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, maxTrees)
  trunks.castShadow = true
  crowns.castShadow = true
  crowns.receiveShadow = true

  const foliagePalette = [
    new THREE.Color(0x9fb886),
    new THREE.Color(0x8aa676),
    new THREE.Color(0xabc28c),
    new THREE.Color(0x7d996c),
    new THREE.Color(0xb5be8a),
  ]

  const dummy = new THREE.Object3D()
  for (let i = 0; i < maxTrees; i++) {
    const [tx, tz] = treeCoords[i]
    const ty = getElevationAtXZ(tx, tz)
    const scale = 0.82 + ((i * 37) % 10) * 0.058

    dummy.position.set(tx, ty + 1.8 * scale, tz)
    dummy.scale.set(scale, scale, scale)
    dummy.rotation.set(0, (i * 1.7) % 6.28, 0)
    dummy.updateMatrix()
    trunks.setMatrixAt(i, dummy.matrix)

    dummy.position.set(tx, ty + 4.45 * scale, tz)
    dummy.scale.set(scale * 1.12, scale * 0.96, scale * 1.08)
    dummy.rotation.set(0, (i * 2.3) % 6.28, 0)
    dummy.updateMatrix()
    crowns.setMatrixAt(i, dummy.matrix)
    crowns.setColorAt(i, foliagePalette[i % foliagePalette.length])
  }
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true
  root.add(trunks)
  root.add(crowns)

  // 7b. Galvanized Toronto Streetlamps (strictly clear of cross-roads, arms overhanging 100% INWARD over the asphalt!)
  const lampPositions = computeSafeStreetLampPlacements()
  const lampCount = lampPositions.length
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x8e99a8,
    metalness: 0.74,
    roughness: 0.28,
  })
  const lampPoleGeo = new THREE.CylinderGeometry(0.08, 0.13, 7.2, 6)
  const lampArmGeo = new THREE.BoxGeometry(1.9, 0.1, 0.12)
  // Extend arm along local +X so rotY = atan2(-inwardZ, inwardX) points 100% INWARD over the street!
  lampArmGeo.translate(0.95, 3.5, 0)
  const mergedLampPole = safeMerge([lampPoleGeo, lampArmGeo])
  const streetLampBulbMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
  if (mergedLampPole && lampCount > 0) {
    const polesInst = new THREE.InstancedMesh(mergedLampPole, poleMat, lampCount)
    const bulbsInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.55, 0.14, 0.28),
      streetLampBulbMat,
      lampCount,
    )
    for (let i = 0; i < lampCount; i++) {
      const lp = lampPositions[i]
      const ly = getElevationAtXZ(lp.x, lp.z)
      dummy.position.set(lp.x, ly + 3.6, lp.z)
      dummy.scale.set(1, 1, 1)
      dummy.rotation.set(0, lp.rotY, 0)
      dummy.updateMatrix()
      polesInst.setMatrixAt(i, dummy.matrix)

      dummy.position.set(lp.x + lp.inwardX * 1.65, ly + 7.05, lp.z + lp.inwardZ * 1.65)
      dummy.updateMatrix()
      bulbsInst.setMatrixAt(i, dummy.matrix)
    }
    root.add(polesInst)
    root.add(bulbsInst)
  }

  // 8. Authentic Octagonal Ontario STOP (+ "ALL WAY" plaque) & MAXIMUM 40/60 Signs on Right Curb Verge!
  const stopTex = createSignCanvasTexture('stop')
  const allWayTex = createAllWayPlaqueTexture()
  const max40Tex = createSignCanvasTexture('max40')
  const max60Tex = createSignCanvasTexture('max60')

  const signBackMat = new THREE.MeshStandardMaterial({
    color: 0xb8c2ce,
    metalness: 0.45,
    roughness: 0.48,
  })
  const stopFrontMat = new THREE.MeshStandardMaterial({
    map: stopTex,
    alphaTest: 0.4,
    roughness: 0.42,
  })
  const allWayFrontMat = new THREE.MeshStandardMaterial({
    map: allWayTex,
    roughness: 0.42,
  })
  const max40FrontMat = new THREE.MeshStandardMaterial({ map: max40Tex, roughness: 0.42 })
  const max60FrontMat = new THREE.MeshStandardMaterial({ map: max60Tex, roughness: 0.42 })

  for (const s of furniture.signs) {
    const sy = getElevationAtXZ(s.x, s.z)
    const sg = new THREE.Group()
    sg.position.set(s.x, sy, s.z)
    sg.rotation.y = -(s.approachBearingDeg * Math.PI) / 180

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.75, 8), poleMat)
    pole.position.y = 1.375
    sg.add(pole)

    if (s.kind === 'stop' || s.kind === 'stop-all-way') {
      // True Octagonal Red Ontario STOP Sign!
      const stopFront = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.88), stopFrontMat)
      stopFront.position.set(0, 2.68, 0.03)
      sg.add(stopFront)

      const stopBack = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.03, 8), signBackMat)
      stopBack.rotation.x = Math.PI / 2
      stopBack.rotation.y = Math.PI / 8
      stopBack.position.set(0, 2.68, 0.01)
      sg.add(stopBack)

      if (s.kind === 'stop-all-way') {
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.03), [
          signBackMat,
          signBackMat,
          signBackMat,
          signBackMat,
          allWayFrontMat,
          signBackMat,
        ])
        plaque.position.set(0, 2.08, 0.02)
        sg.add(plaque)
      }
    } else {
      const faceMat = s.kind === 'max40' ? max40FrontMat : max60FrontMat
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.02, 0.04), [
        signBackMat,
        signBackMat,
        signBackMat,
        signBackMat,
        faceMat,
        signBackMat,
      ])
      board.position.y = 2.68
      sg.add(board)
    }
    root.add(sg)
  }

  // Working 3D Ontario Overhead Cantilever Traffic Signals (Far-Right Corner, Clear of Both Roads!)
  const trafficLights: BuiltWorldHandles['trafficLights'] = []
  const signalHeadMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.42 })
  const lensGeo = new THREE.SphereGeometry(0.14, 8, 8)

  for (const sp of furniture.signals) {
    const ly = getElevationAtXZ(sp.x, sp.z)
    const lg = new THREE.Group()
    lg.position.set(sp.x, ly, sp.z)
    lg.rotation.y = -(sp.approachBearingDeg * Math.PI) / 180

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 6.6, 8), poleMat)
    mast.position.y = 3.3
    lg.add(mast)

    // Cantilever arm extends left (-X) across the approaching lanes from the far-right sidewalk pole
    const armLen = sp.roadWidth >= 14 ? 8.2 : 6.2
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, armLen, 8), poleMat)
    arm.rotation.z = Math.PI / 2
    arm.position.set(-armLen / 2, 6.25, 0)
    lg.add(arm)

    const redMat = new THREE.MeshBasicMaterial({ color: 0x3b0a0a })
    const amberMat = new THREE.MeshBasicMaterial({ color: 0x3b1a03 })
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e })

    // Dual Ontario overhead signal heads (curb lane + passing lane)
    const headOffsets = sp.roadWidth >= 14 ? [-3.8, -7.2] : [-4.6]
    for (const hx of headOffsets) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.38, 0.42), signalHeadMat)
      head.position.set(hx, 5.75, 0)
      lg.add(head)

      const r = new THREE.Mesh(lensGeo, redMat)
      r.position.set(hx, 6.15, 0.22)
      lg.add(r)
      const a = new THREE.Mesh(lensGeo, amberMat)
      a.position.set(hx, 5.75, 0.22)
      lg.add(a)
      const g = new THREE.Mesh(lensGeo, greenMat)
      g.position.set(hx, 5.35, 0.22)
      lg.add(g)
    }

    trafficLights.push({ redMat, amberMat, greenMat })
    root.add(lg)
  }

  // 9. Sleek Forza/FSD "Next 115m Ahead" Translucent AR Guidance Ribbon (Zero Double-Back Overlap!)
  const guidanceMat = new THREE.MeshBasicMaterial({
    map: createGuidanceStripTexture(),
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  let guidanceMesh: THREE.Mesh | null = null
  let cachedXZ: [number, number][] = []
  let cachedCumDist: number[] = []
  let lastBuiltDistM = -999

  function setRoutePolyline(_route: G2Route, rightLanePoints: readonly CoordTuple[]) {
    cachedXZ = rightLanePoints.map(lngLatToWorldXZ)
    cachedCumDist = [0]
    for (let i = 1; i < cachedXZ.length; i++) {
      const prev = cachedXZ[i - 1]
      const cur = cachedXZ[i]
      cachedCumDist.push(cachedCumDist[i - 1] + Math.hypot(cur[0] - prev[0], cur[1] - prev[1]))
    }
    lastBuiltDistM = -999
    updateAheadGuidance(0)
  }

  function updateAheadGuidance(playerDistM: number) {
    // Only rebuild when player moves >= 6 meters (eliminates per-frame geometry allocation!)
    if (Math.abs(playerDistM - lastBuiltDistM) < 6 && guidanceMesh) return
    lastBuiltDistM = playerDistM

    if (guidanceMesh) {
      root.remove(guidanceMesh)
      guidanceMesh.geometry.dispose()
      guidanceMesh = null
    }
    if (cachedXZ.length < 2) return

    const startM = Math.max(0, playerDistM + 3)
    const endM = startM + 115
    const slicePts: [number, number][] = []

    for (let i = 0; i < cachedXZ.length; i++) {
      const d = cachedCumDist[i]
      if (d >= startM && d <= endM) {
        slicePts.push(cachedXZ[i])
      } else if (d > endM && slicePts.length > 0) {
        slicePts.push(cachedXZ[i])
        break
      }
    }

    if (slicePts.length < 2) return
    const geo = buildRoadRibbonGeometry(slicePts, 1.55, 0.068, 7.5)
    if (geo) {
      guidanceMesh = new THREE.Mesh(geo, guidanceMat)
      root.add(guidanceMesh)
    }
  }

  scene.add(root)
  return { root, trafficLights, streetLampBulbMat, setRoutePolyline, updateAheadGuidance }
}
