import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PORT_UNION_BUILDINGS, PORT_UNION_ROADS } from '$lib/data/portUnionWorld'
import type { CoordTuple, G2Route } from '$lib/domain/schema'
import { getFsdPalette } from './fsdTheme'
import {
  clipRoadMarkingsOutsideIntersections,
  computeAllRoadIntersectionPatches,
  computeRoadSlopePitchRad,
  computeRouteRoadFurniture,
  computeSafeFireHydrantPlacements,
  computeSafeStreetLampPlacements,
  computeSkipMarkingsRoadIndices,
  getElevationAtXZ,
  getKingstonTtcBusShelterPlacement,
  getPlazaDrivewayPoints,
  lngLatToWorldXZ,
  PLAZA_DRIVEWAY_WIDTH_M,
  type RoadSignKind,
} from './worldLayout'

export { computeRoadSlopePitchRad, getElevationAtXZ, lngLatToWorldXZ }

/** Normalize geometry to non-indexed with position/normal/uv for safe mergeGeometries */
function prepForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone()
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  const posCount = g.getAttribute('position').count
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(posCount * 2), 2))
  }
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

/** Razor-sharp Tesla FSD minimalist Ontario lane vectors (pure white lines + amber-yellow centerlines) */
function createFsdRoadMarkingsTexture(lanes: number): THREE.CanvasTexture {
  const w = 512
  const h = 1024
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, w, h)

    // Crisp pure white outer road boundaries
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)'
    ctx.fillRect(10, 0, 10, h)
    ctx.fillRect(w - 20, 0, 10, h)

    if (lanes >= 4) {
      // Double solid amber-yellow Ontario arterial centerline (Sheppard Ave E / Kingston Rd)
      ctx.fillStyle = 'rgba(234, 179, 8, 0.96)'
      ctx.fillRect(w / 2 - 12, 0, 9, h)
      ctx.fillRect(w / 2 + 3, 0, 9, h)

      // Ultra-clean dashed white lane dividers
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)'
      const dashCount = 4
      const seg = h / dashCount
      for (let i = 0; i < dashCount; i++) {
        ctx.fillRect(w * 0.25 - 4.5, i * seg + 28, 9, seg * 0.42)
        ctx.fillRect(w * 0.75 - 4.5, i * seg + 28, 9, seg * 0.42)
      }
    } else {
      // 2-lane Port Union street: clean dashed yellow centerline
      ctx.fillStyle = 'rgba(234, 179, 8, 0.94)'
      const dashCount = 4
      const seg = h / dashCount
      for (let i = 0; i < dashCount; i++) {
        ctx.fillRect(w / 2 - 4.5, i * seg + 30, 9, seg * 0.4)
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

/** Crisp Tesla-style high-contrast Ontario Regulatory & Warning Signs */
function createSignCanvasTexture(kind: Exclude<RoadSignKind, 'stop-all-way'>): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, size, size)

    const drawDiamond = (fill: string, stroke: string) => {
      ctx.beginPath()
      ctx.moveTo(size / 2, 10)
      ctx.lineTo(size - 10, size / 2)
      ctx.lineTo(size / 2, size - 10)
      ctx.lineTo(10, size / 2)
      ctx.closePath()
      ctx.fillStyle = fill
      ctx.fill()
      ctx.lineWidth = 10
      ctx.strokeStyle = stroke
      ctx.stroke()
    }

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
      ctx.fillStyle = '#dc2626'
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
    } else if (kind === 'max40' || kind === 'max60') {
      ctx.fillStyle = '#ffffff'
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
    } else if (kind === 'school-zone') {
      // Authentic Ontario fluorescent yellow-green School Zone pentagon!
      ctx.beginPath()
      ctx.moveTo(size / 2, 14)
      ctx.lineTo(size - 24, 96)
      ctx.lineTo(size - 40, size - 16)
      ctx.lineTo(40, size - 16)
      ctx.lineTo(24, 96)
      ctx.closePath()
      ctx.fillStyle = '#bef264'
      ctx.fill()
      ctx.lineWidth = 12
      ctx.strokeStyle = '#0f172a'
      ctx.stroke()
      ctx.fillStyle = '#0f172a'
      ctx.font = '900 34px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('SCHOOL', size / 2, 118)
      ctx.font = '900 72px Inter, system-ui, sans-serif'
      ctx.fillText('40', size / 2, 192)
    } else if (kind === 'stop-ahead') {
      drawDiamond('#facc15', '#0f172a')
      // Mini red octagon + black up arrow
      ctx.fillStyle = '#dc2626'
      ctx.beginPath()
      ctx.arc(size / 2, 152, 34, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = '900 20px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('STOP', size / 2, 153)
      ctx.fillStyle = '#0f172a'
      ctx.beginPath()
      ctx.moveTo(size / 2, 50)
      ctx.lineTo(size / 2 + 28, 92)
      ctx.lineTo(size / 2 + 10, 92)
      ctx.lineTo(size / 2 + 10, 110)
      ctx.lineTo(size / 2 - 10, 110)
      ctx.lineTo(size / 2 - 10, 92)
      ctx.lineTo(size / 2 - 28, 92)
      ctx.closePath()
      ctx.fill()
    } else if (kind === 'hill-grade') {
      drawDiamond('#facc15', '#0f172a')
      // Uphill wedge + grade text
      ctx.fillStyle = '#0f172a'
      ctx.beginPath()
      ctx.moveTo(64, 170)
      ctx.lineTo(192, 118)
      ctx.lineTo(192, 170)
      ctx.closePath()
      ctx.fill()
      ctx.font = '900 32px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('HILL', size / 2, 98)
    } else if (kind === 'cyclist-share') {
      drawDiamond('#facc15', '#0f172a')
      // Bicycle wheels + "1m" Ontario passing law label
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 8
      ctx.beginPath()
      ctx.arc(92, 146, 20, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(164, 146, 20, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(92, 146)
      ctx.lineTo(128, 114)
      ctx.lineTo(164, 146)
      ctx.moveTo(128, 114)
      ctx.lineTo(128, 146)
      ctx.stroke()
      ctx.fillStyle = '#0f172a'
      ctx.font = '900 34px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('1m', size / 2, 90)
    } else if (kind === 'signal-ahead') {
      drawDiamond('#facc15', '#0f172a')
      // Black vertical signal housing + Red/Amber/Green lenses
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(102, 64, 52, 128)
      const colors = ['#ef4444', '#facc15', '#22c55e']
      colors.forEach((c, idx) => {
        ctx.fillStyle = c
        ctx.beginPath()
        ctx.arc(size / 2, 88 + idx * 40, 14, 0, Math.PI * 2)
        ctx.fill()
      })
    } else if (kind === 'ttc-bus-stop') {
      // Authentic Toronto TTC Bus Stop Blade (Red header + White Route 86)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(40, 12, size - 80, size - 24)
      ctx.fillStyle = '#dc2626'
      ctx.fillRect(40, 12, size - 80, 84)
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 8
      ctx.strokeRect(40, 12, size - 80, size - 24)
      ctx.fillStyle = '#ffffff'
      ctx.font = '900 42px Inter, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('TTC', size / 2, 68)
      ctx.fillStyle = '#0f172a'
      ctx.font = '900 78px Inter, system-ui, sans-serif'
      ctx.fillText('86', size / 2, 174)
      ctx.font = '800 22px Inter, system-ui, sans-serif'
      ctx.fillText('BUS STOP', size / 2, 222)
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
    ctx.fillStyle = '#dc2626'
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

/** Minimalist architectural DriveTest Centre fascia sign at 91 Rylander Blvd */
function createDriveTestSignTexture(): THREE.CanvasTexture {
  const w = 1024
  const h = 192
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#2563eb'
    ctx.fillRect(0, h - 12, w, 12)

    ctx.fillStyle = '#f8fafc'
    ctx.font = '800 66px Inter, system-ui, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText('DriveTest', 48, 86)

    ctx.fillStyle = '#93c5fd'
    ctx.font = '700 32px Inter, system-ui, sans-serif'
    ctx.fillText('TORONTO PORT UNION  ·  91 RYLANDER BLVD', 376, 90)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Crisp white Ontario pavement arrow texture (Straight, Right Turn, Left Turn) */
function createLaneArrowTexture(kind: 'straight' | 'right' | 'left'): THREE.CanvasTexture {
  const w = 256
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)'
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)'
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
  rawPts: readonly (readonly [number, number])[],
  width: number,
  yOffset: number,
  uvTileLengthM: number,
): THREE.BufferGeometry | null {
  if (rawPts.length < 2) return null

  // Subdivide segments > 10m so asphalt, lane markings, and the 3m-sampled Tesla FSD blue ribbon
  // follow the exact same smooth Durness Ave hill elevation curve (zero buried ribbon at hill base!)
  const pts: [number, number][] = [[rawPts[0][0], rawPts[0][1]]]
  for (let i = 1; i < rawPts.length; i++) {
    const [x0, z0] = rawPts[i - 1]
    const [x1, z1] = rawPts[i]
    const segLen = Math.hypot(x1 - x0, z1 - z0)
    const steps = Math.max(1, Math.ceil(segLen / 10))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      pts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t])
    }
  }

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

/** Signature Tesla FSD electric-blue predictive trajectory ribbon texture */
function createTeslaFsdPathTexture(): THREE.CanvasTexture {
  const w = 128
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, w, h)
    // Soft feathered electric Tesla blue ribbon
    const sideGrad = ctx.createLinearGradient(0, 0, w, 0)
    sideGrad.addColorStop(0, 'rgba(37, 99, 235, 0)')
    sideGrad.addColorStop(0.14, 'rgba(37, 99, 235, 0.52)')
    sideGrad.addColorStop(0.5, 'rgba(59, 130, 246, 0.72)')
    sideGrad.addColorStop(0.86, 'rgba(37, 99, 235, 0.52)')
    sideGrad.addColorStop(1, 'rgba(37, 99, 235, 0)')
    ctx.fillStyle = sideGrad
    ctx.fillRect(0, 0, w, h)

    // Crisp luminous center spine
    const coreGrad = ctx.createLinearGradient(0, 0, w, 0)
    coreGrad.addColorStop(0.32, 'rgba(147, 197, 253, 0)')
    coreGrad.addColorStop(0.5, 'rgba(191, 219, 254, 0.58)')
    coreGrad.addColorStop(0.68, 'rgba(147, 197, 253, 0)')
    ctx.fillStyle = coreGrad
    ctx.fillRect(0, 0, w, h)

    // Subtle forward guidance chevron
    ctx.strokeStyle = 'rgba(239, 246, 255, 0.55)'
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(42, 150)
    ctx.lineTo(64, 122)
    ctx.lineTo(86, 150)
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
    readonly id: string
    readonly redMat: THREE.MeshBasicMaterial
    readonly amberMat: THREE.MeshBasicMaterial
    readonly greenMat: THREE.MeshBasicMaterial
  }[]
  readonly streetLampBulbMat: THREE.MeshBasicMaterial
  readonly applyFsdTheme: (isDark: boolean) => void
  readonly setRoutePolyline: (route: G2Route, rightLanePoints: readonly CoordTuple[]) => void
  readonly updateAheadGuidance: (playerDistM: number, playerX?: number, playerZ?: number) => void
}

export function buildPortUnion3DWorld(scene: THREE.Scene): BuiltWorldHandles {
  const root = new THREE.Group()
  const initPalette = getFsdPalette(false)

  // 1. Pure Minimalist Tesla FSD Matte Ground Plane (Zero noisy grass!)
  const groundMat = new THREE.MeshStandardMaterial({
    color: initPalette.groundHex,
    roughness: 0.96,
    metalness: 0.0,
  })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), groundMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.set(60, -0.06, -260)
  ground.receiveShadow = true
  root.add(ground)

  // 2. Clean Architectural Matte Asphalt & Sidewalk Curbs
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: initPalette.asphaltHex,
    roughness: 0.86,
    metalness: 0.04,
  })
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: initPalette.sidewalkHex,
    roughness: 0.92,
    metalness: 0.0,
  })

  // Lane markings render cleanly on asphalt WITHOUT polygonOffset so intersection pads NEVER get punched through!
  const markings2Mat = new THREE.MeshStandardMaterial({
    map: createFsdRoadMarkingsTexture(2),
    transparent: true,
    roughness: 0.65,
    depthWrite: false,
  })
  const markings4Mat = new THREE.MeshStandardMaterial({
    map: createFsdRoadMarkingsTexture(4),
    transparent: true,
    roughness: 0.65,
    depthWrite: false,
  })

  // Compute exact route-derived crosswalks, STOP bars, signs, signals, arrows & intersection pads FIRST
  // so road lane markings are geometrically clipped strictly outside EVERY intersection zone!
  const furniture = computeRouteRoadFurniture()

  // 3. MERGE ALL 80 Real Port Union OSM Streets into ultra-fast draw calls
  const sidewalkGeos: THREE.BufferGeometry[] = []
  const asphaltGeos: THREE.BufferGeometry[] = []
  const markings2Geos: THREE.BufferGeometry[] = []
  const markings4Geos: THREE.BufferGeometry[] = []

  for (let rIdx = 0; rIdx < PORT_UNION_ROADS.length; rIdx++) {
    const road = PORT_UNION_ROADS[rIdx]
    const swGeo = buildRoadRibbonGeometry(road.pts, road.width + 4.2, -0.01, 10)
    if (swGeo) sidewalkGeos.push(swGeo)

    const rdGeo = buildRoadRibbonGeometry(road.pts, road.width, 0.02, 12)
    if (rdGeo) asphaltGeos.push(rdGeo)
  }

  // Geometrically clipped lane markings: ZERO yellow centerlines or white lane stripes inside ANY intersection!
  const skipMarkingRoads = computeSkipMarkingsRoadIndices(PORT_UNION_ROADS)
  const clippedMarkings = clipRoadMarkingsOutsideIntersections(
    PORT_UNION_ROADS,
    skipMarkingRoads,
    furniture.intersectionPads,
  )
  for (const seg of clippedMarkings) {
    const mkGeo = buildRoadRibbonGeometry(seg.pts, seg.width, 0.036, 22)
    if (mkGeo) {
      if (seg.lanes >= 4) markings4Geos.push(mkGeo)
      else markings2Geos.push(mkGeo)
    }
  }

  // 91 Rylander Plaza Paved Lot + Exact Route-Derived Driveway
  const plazaLotGeo = new THREE.PlaneGeometry(145, 78)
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

  // 3b. Clean Asphalt Intersection Patches across ALL Port Union road junctions (above lane stripes 0.036, below crosswalks 0.056)
  // Guarantees ZERO yellow centerlines or white lane dashes ever cut across each other inside any intersection!
  const padGeos: THREE.BufferGeometry[] = []
  for (const pad of furniture.intersectionPads) {
    const g = new THREE.CircleGeometry(pad.radius, 18)
    g.rotateX(-Math.PI / 2)
    g.translate(pad.x, getElevationAtXZ(pad.x, pad.z) + 0.047, pad.z)
    padGeos.push(g)
  }
  const rectPatches = computeAllRoadIntersectionPatches(PORT_UNION_ROADS)
  for (const patch of rectPatches) {
    const g = new THREE.PlaneGeometry(patch.widthM, patch.lengthM)
    g.rotateX(-Math.PI / 2)
    g.rotateY(patch.rotY)
    g.translate(patch.x, getElevationAtXZ(patch.x, patch.z) + 0.048, patch.z)
    padGeos.push(g)
  }
  const mergedPads = safeMerge(padGeos)
  if (mergedPads) {
    const m = new THREE.Mesh(mergedPads, asphaltMat)
    m.receiveShadow = true
    root.add(m)
  }

  // 4. Crisp Yellow DriveTest Parking Stalls aligned to exact departure heading (~342 deg) around (0,0)!
  const drivePts = getPlazaDrivewayPoints()
  const depDx = drivePts[2][0] - drivePts[1][0]
  const depDz = drivePts[2][1] - drivePts[1][1]
  // Align parking bay lines parallel to the hero Tesla's starting vector so Bay #1 frames (0,0) squarely!
  const bayYaw = Math.atan2(-depDx, -depDz)
  const bayQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bayYaw)
  const bayMat = new THREE.Matrix4().compose(
    new THREE.Vector3(0, 0, 0),
    bayQuat,
    new THREE.Vector3(1, 1, 1),
  )

  // Shift grid by +1.35m right (hero Tesla start lane offset) so Bay #1 frames the Tesla dead-center with ZERO line under the car!
  const yellowGeos: THREE.BufferGeometry[] = []
  for (let i = -4; i <= 5; i++) {
    const lineX = -0.3 + i * 3.3
    const g = new THREE.PlaneGeometry(0.14, 5.4)
    g.rotateX(-Math.PI / 2)
    g.translate(lineX, 0.042, 0.2)
    g.applyMatrix4(bayMat)
    yellowGeos.push(g)
  }
  const bayBackLine = new THREE.PlaneGeometry(29.8, 0.16)
  bayBackLine.rotateX(-Math.PI / 2)
  bayBackLine.translate(1.35, 0.042, 2.9)
  bayBackLine.applyMatrix4(bayMat)
  yellowGeos.push(bayBackLine)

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
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.68 }),
    )
    m.receiveShadow = true
    root.add(m)
  }

  // 5. Crisp White Ontario STOP Bars + Zebra Crosswalks (100% route-derived)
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

    const stopBar = new THREE.PlaneGeometry(cw.roadWidth * 0.46, 0.56)
    stopBar.rotateX(-Math.PI / 2)
    stopBar.translate(cw.roadWidth * 0.25, 0, 2.5)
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
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }),
    )
    m.receiveShadow = true
    root.add(m)
  }

  // Painted Intersection Directional Lane Arrows
  const arrowMats = {
    straight: new THREE.MeshStandardMaterial({
      map: createLaneArrowTexture('straight'),
      transparent: true,
      roughness: 0.65,
      depthWrite: false,
    }),
    right: new THREE.MeshStandardMaterial({
      map: createLaneArrowTexture('right'),
      transparent: true,
      roughness: 0.65,
      depthWrite: false,
    }),
    left: new THREE.MeshStandardMaterial({
      map: createLaneArrowTexture('left'),
      transparent: true,
      roughness: 0.65,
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

  // 6. Crisp Frosted Architectural Port Union Building Volumes + Subtle 3D Edge Outlines (Pure Tesla FSD!)
  const ghostBuildingMat = new THREE.MeshStandardMaterial({
    color: initPalette.buildingHex,
    roughness: 0.88,
    metalness: 0.04,
    transparent: true,
    opacity: initPalette.buildingOpacity,
    depthWrite: true,
  })
  const ghostPlazaMat = new THREE.MeshStandardMaterial({
    color: initPalette.buildingHex,
    roughness: 0.86,
    metalness: 0.05,
    transparent: true,
    opacity: Math.min(0.76, initPalette.buildingOpacity + 0.1),
    depthWrite: true,
  })
  const buildingEdgeMat = new THREE.LineBasicMaterial({
    color: initPalette.buildingEdgeHex,
    transparent: true,
    opacity: 0.42,
  })

  const residentialGeos: THREE.BufferGeometry[] = []
  const plazaGeos: THREE.BufferGeometry[] = []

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
    const height = b.kind === 'plaza' ? Math.min(5.2, b.height) : Math.min(5.0, b.height * 0.78)

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: false,
    })
    extrude.rotateX(-Math.PI / 2)
    extrude.translate(0, baseY, 0)

    if (b.kind === 'plaza') plazaGeos.push(extrude)
    else residentialGeos.push(extrude)
  }

  const mergedRes = safeMerge(residentialGeos)
  if (mergedRes) {
    root.add(new THREE.Mesh(mergedRes, ghostBuildingMat))
    const edges = new THREE.EdgesGeometry(mergedRes, 25)
    root.add(new THREE.LineSegments(edges, buildingEdgeMat))
  }
  const mergedPlaza = safeMerge(plazaGeos)
  if (mergedPlaza) {
    root.add(new THREE.Mesh(mergedPlaza, ghostPlazaMat))
    const plazaEdges = new THREE.EdgesGeometry(mergedPlaza, 25)
    root.add(new THREE.LineSegments(plazaEdges, buildingEdgeMat))
  }

  // Minimalist Architectural "DriveTest · Toronto Port Union · 91 Rylander Blvd" Fascia Signboard
  const dtSignMat = new THREE.MeshStandardMaterial({
    map: createDriveTestSignTexture(),
    roughness: 0.35,
    metalness: 0.1,
  })
  const dtSignMesh = new THREE.Mesh(new THREE.BoxGeometry(16.5, 2.2, 0.3), dtSignMat)
  dtSignMesh.position.set(24.4, 4.35, -54.8)
  dtSignMesh.rotation.y = 0.281
  root.add(dtSignMesh)

  // 6b. Minimalist Scarborough Red Fire Hydrants along curbs (1 InstancedMesh)
  const hydrants = computeSafeFireHydrantPlacements()
  if (hydrants.length > 0) {
    const hydBody = new THREE.CylinderGeometry(0.13, 0.15, 0.74, 8)
    hydBody.translate(0, 0.37, 0)
    const hydCap = new THREE.SphereGeometry(0.14, 8, 6)
    hydCap.translate(0, 0.74, 0)
    const hydGeo = safeMerge([hydBody, hydCap])
    if (hydGeo) {
      const hydMat = new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        roughness: 0.45,
        metalness: 0.15,
      })
      const hydInst = new THREE.InstancedMesh(hydGeo, hydMat, hydrants.length)
      const hDummy = new THREE.Object3D()
      for (let i = 0; i < hydrants.length; i++) {
        const [hx, hz] = hydrants[i]
        hDummy.position.set(hx, getElevationAtXZ(hx, hz), hz)
        hDummy.rotation.set(0, 0, 0)
        hDummy.scale.set(1, 1, 1)
        hDummy.updateMatrix()
        hydInst.setMatrixAt(i, hDummy.matrix)
      }
      root.add(hydInst)
    }
  }

  // 6c. Minimalist Frosted Toronto TTC Bus Shelter on Kingston Rd
  const shelter = getKingstonTtcBusShelterPlacement()
  const shelterGroup = new THREE.Group()
  shelterGroup.position.set(shelter.x, getElevationAtXZ(shelter.x, shelter.z), shelter.z)
  shelterGroup.rotation.y = -(shelter.bearingDeg * Math.PI) / 180
  const poleMat = new THREE.MeshStandardMaterial({
    color: initPalette.poleHex,
    metalness: 0.45,
    roughness: 0.38,
  })
  const glassShelterMat = new THREE.MeshPhysicalMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.28,
    roughness: 0.12,
  })
  const ttcRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
  const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 4.2), poleMat)
  roofMesh.position.set(0, 2.55, 0)
  shelterGroup.add(roofMesh)
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.2, 4.24), ttcRedMat)
  fascia.position.set(0, 2.66, 0)
  shelterGroup.add(fascia)
  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.25, 3.8), glassShelterMat)
  backGlass.position.set(0.75, 1.25, 0)
  shelterGroup.add(backGlass)
  for (const pz of [-1.95, 1.95]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.55, 0.09), poleMat)
    post.position.set(0.75, 1.275, pz)
    shelterGroup.add(post)
    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.55, 0.09), poleMat)
    frontPost.position.set(-0.75, 1.275, pz)
    shelterGroup.add(frontPost)
  }
  root.add(shelterGroup)

  // 7. Minimalist Streetlamp Posts (Strictly clear of cross-roads, arms overhanging INWARD!)
  const lampPositions = computeSafeStreetLampPlacements()
  const lampCount = lampPositions.length
  const lampPoleGeo = new THREE.CylinderGeometry(0.07, 0.11, 7.0, 6)
  const lampArmGeo = new THREE.BoxGeometry(1.85, 0.09, 0.1)
  lampArmGeo.translate(0.92, 3.42, 0)
  const mergedLampPole = safeMerge([lampPoleGeo, lampArmGeo])
  const streetLampBulbMat = new THREE.MeshBasicMaterial({ color: initPalette.lampBulbHex })
  const dummy = new THREE.Object3D()
  if (mergedLampPole && lampCount > 0) {
    const polesInst = new THREE.InstancedMesh(mergedLampPole, poleMat, lampCount)
    const bulbsInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.5, 0.12, 0.24),
      streetLampBulbMat,
      lampCount,
    )
    for (let i = 0; i < lampCount; i++) {
      const lp = lampPositions[i]
      const ly = getElevationAtXZ(lp.x, lp.z)
      dummy.position.set(lp.x, ly + 3.5, lp.z)
      dummy.scale.set(1, 1, 1)
      dummy.rotation.set(0, lp.rotY, 0)
      dummy.updateMatrix()
      polesInst.setMatrixAt(i, dummy.matrix)

      dummy.position.set(lp.x + lp.inwardX * 1.6, ly + 6.86, lp.z + lp.inwardZ * 1.6)
      dummy.updateMatrix()
      bulbsInst.setMatrixAt(i, dummy.matrix)
    }
    root.add(polesInst)
    root.add(bulbsInst)
  }

  // 8. High-Contrast Tesla FSD Ontario Road Signs (STOP, ALL WAY, MAX 40/60, School Zone, Warning Diamonds & TTC 86)
  const stopTex = createSignCanvasTexture('stop')
  const allWayTex = createAllWayPlaqueTexture()
  const max40Tex = createSignCanvasTexture('max40')
  const max60Tex = createSignCanvasTexture('max60')
  const schoolZoneTex = createSignCanvasTexture('school-zone')
  const stopAheadTex = createSignCanvasTexture('stop-ahead')
  const hillGradeTex = createSignCanvasTexture('hill-grade')
  const cyclistShareTex = createSignCanvasTexture('cyclist-share')
  const signalAheadTex = createSignCanvasTexture('signal-ahead')
  const ttcStopTex = createSignCanvasTexture('ttc-bus-stop')

  const signBackMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.35,
    roughness: 0.5,
  })
  const stopFrontMat = new THREE.MeshStandardMaterial({
    map: stopTex,
    alphaTest: 0.4,
    roughness: 0.35,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: stopTex,
    emissiveIntensity: 0.14,
  })
  const allWayFrontMat = new THREE.MeshStandardMaterial({
    map: allWayTex,
    roughness: 0.35,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: allWayTex,
    emissiveIntensity: 0.14,
  })
  const max40FrontMat = new THREE.MeshStandardMaterial({
    map: max40Tex,
    roughness: 0.35,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: max40Tex,
    emissiveIntensity: 0.06,
  })
  const max60FrontMat = new THREE.MeshStandardMaterial({
    map: max60Tex,
    roughness: 0.35,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: max60Tex,
    emissiveIntensity: 0.06,
  })
  function createSignSilhouetteAlpha(shape: 'diamond' | 'pentagon' | 'rect'): THREE.CanvasTexture {
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 128
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#000000'
      ctx.fillRect(0, 0, 128, 128)
      ctx.fillStyle = '#ffffff'
      if (shape === 'diamond') {
        ctx.beginPath()
        ctx.moveTo(64, 4)
        ctx.lineTo(124, 64)
        ctx.lineTo(64, 124)
        ctx.lineTo(4, 64)
        ctx.closePath()
        ctx.fill()
      } else if (shape === 'pentagon') {
        ctx.beginPath()
        ctx.moveTo(64, 6)
        ctx.lineTo(120, 48)
        ctx.lineTo(106, 122)
        ctx.lineTo(22, 122)
        ctx.lineTo(8, 48)
        ctx.closePath()
        ctx.fill()
      } else {
        ctx.fillRect(10, 4, 108, 120)
      }
    }
    return new THREE.CanvasTexture(c)
  }

  const diamondBackMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    alphaMap: createSignSilhouetteAlpha('diamond'),
    alphaTest: 0.4,
    metalness: 0.35,
    roughness: 0.5,
  })
  const pentagonBackMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    alphaMap: createSignSilhouetteAlpha('pentagon'),
    alphaTest: 0.4,
    metalness: 0.35,
    roughness: 0.5,
  })
  const ttcBackMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    alphaMap: createSignSilhouetteAlpha('rect'),
    alphaTest: 0.4,
    metalness: 0.35,
    roughness: 0.5,
  })

  const warningSignMats: Record<
    string,
    { front: THREE.MeshStandardMaterial; back: THREE.MeshStandardMaterial }
  > = {
    'school-zone': {
      front: new THREE.MeshStandardMaterial({
        map: schoolZoneTex,
        alphaTest: 0.4,
        roughness: 0.32,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: schoolZoneTex,
        emissiveIntensity: 0.12,
      }),
      back: pentagonBackMat,
    },
    'stop-ahead': {
      front: new THREE.MeshStandardMaterial({
        map: stopAheadTex,
        alphaTest: 0.4,
        roughness: 0.35,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: stopAheadTex,
        emissiveIntensity: 0.1,
      }),
      back: diamondBackMat,
    },
    'hill-grade': {
      front: new THREE.MeshStandardMaterial({
        map: hillGradeTex,
        alphaTest: 0.4,
        roughness: 0.35,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: hillGradeTex,
        emissiveIntensity: 0.1,
      }),
      back: diamondBackMat,
    },
    'cyclist-share': {
      front: new THREE.MeshStandardMaterial({
        map: cyclistShareTex,
        alphaTest: 0.4,
        roughness: 0.35,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: cyclistShareTex,
        emissiveIntensity: 0.1,
      }),
      back: diamondBackMat,
    },
    'signal-ahead': {
      front: new THREE.MeshStandardMaterial({
        map: signalAheadTex,
        alphaTest: 0.4,
        roughness: 0.35,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signalAheadTex,
        emissiveIntensity: 0.1,
      }),
      back: diamondBackMat,
    },
    'ttc-bus-stop': {
      front: new THREE.MeshStandardMaterial({
        map: ttcStopTex,
        alphaTest: 0.4,
        roughness: 0.35,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: ttcStopTex,
        emissiveIntensity: 0.08,
      }),
      back: ttcBackMat,
    },
  }
  const retroreflectiveSignMats: THREE.MeshStandardMaterial[] = [
    stopFrontMat,
    allWayFrontMat,
    max40FrontMat,
    max60FrontMat,
    ...Object.values(warningSignMats).map((m) => m.front),
  ]

  for (const s of furniture.signs) {
    const sy = getElevationAtXZ(s.x, s.z)
    const sg = new THREE.Group()
    sg.position.set(s.x, sy, s.z)
    sg.rotation.y = -(s.approachBearingDeg * Math.PI) / 180

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.75, 8), poleMat)
    pole.position.y = 1.375
    sg.add(pole)

    if (s.kind === 'stop' || s.kind === 'stop-all-way') {
      const stopFront = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), stopFrontMat)
      stopFront.position.set(0, 2.68, 0.03)
      sg.add(stopFront)

      const stopBack = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.03, 8), signBackMat)
      stopBack.rotation.x = Math.PI / 2
      stopBack.rotation.y = Math.PI / 8
      stopBack.position.set(0, 2.68, 0.01)
      sg.add(stopBack)

      if (s.kind === 'stop-all-way') {
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.25, 0.03), [
          signBackMat,
          signBackMat,
          signBackMat,
          signBackMat,
          allWayFrontMat,
          signBackMat,
        ])
        plaque.position.set(0, 2.06, 0.02)
        sg.add(plaque)
      }
    } else if (s.kind === 'max40' || s.kind === 'max60') {
      const faceMat = s.kind === 'max40' ? max40FrontMat : max60FrontMat
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.04, 0.04), [
        signBackMat,
        signBackMat,
        signBackMat,
        signBackMat,
        faceMat,
        signBackMat,
      ])
      board.position.y = 2.68
      sg.add(board)
    } else {
      const warnEntry = warningSignMats[s.kind]
      if (warnEntry) {
        const w = s.kind === 'ttc-bus-stop' ? 0.72 : 1.02
        const h = s.kind === 'ttc-bus-stop' ? 1.08 : 1.02
        const front = new THREE.Mesh(new THREE.PlaneGeometry(w, h), warnEntry.front)
        front.position.set(0, 2.68, 0.03)
        sg.add(front)
        const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), warnEntry.back)
        back.rotation.y = Math.PI
        back.position.set(0, 2.68, 0.01)
        sg.add(back)
      }
    }
    root.add(sg)
  }

  // Working Overhead Cantilever Traffic Signals (Authentic Toronto High-Visibility Yellow Signal Heads!)
  const trafficLights: BuiltWorldHandles['trafficLights'] = []
  const signalBackplateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 })
  const signalYellowHousingMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.35,
    metalness: 0.1,
  })
  const lensGeo = new THREE.SphereGeometry(0.21, 12, 12)
  const visorGeo = new THREE.CylinderGeometry(
    0.22,
    0.22,
    0.24,
    12,
    1,
    true,
    -Math.PI * 0.55,
    Math.PI * 1.1,
  )
  visorGeo.rotateX(Math.PI / 2)

  for (const sp of furniture.signals) {
    const ly = getElevationAtXZ(sp.x, sp.z)
    const lg = new THREE.Group()
    lg.position.set(sp.x, ly, sp.z)
    lg.rotation.y = -(sp.approachBearingDeg * Math.PI) / 180

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.6, 8), poleMat)
    mast.position.y = 3.3
    lg.add(mast)

    const armLen = sp.roadWidth >= 14 ? 8.4 : 6.2
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, armLen, 8), poleMat)
    arm.rotation.z = Math.PI / 2
    arm.position.set(-armLen / 2, 6.25, 0)
    lg.add(arm)

    const redMat = new THREE.MeshBasicMaterial({ color: 0x3b0a0a })
    const amberMat = new THREE.MeshBasicMaterial({ color: 0x3b1a03 })
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e })

    const headOffsets = sp.roadWidth >= 14 ? [-3.8, -7.2] : [-4.6]
    for (const hx of headOffsets) {
      // Dark contrast backplate framing the iconic Ontario yellow signal housing
      const backplate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.82, 0.08), signalBackplateMat)
      backplate.position.set(hx, 5.65, -0.06)
      lg.add(backplate)

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.62, 0.38), signalYellowHousingMat)
      head.position.set(hx, 5.65, 0.04)
      lg.add(head)

      const lensYs = [6.14, 5.65, 5.16]
      const lensMats = [redMat, amberMat, greenMat]
      for (let i = 0; i < 3; i++) {
        const lens = new THREE.Mesh(lensGeo, lensMats[i])
        lens.position.set(hx, lensYs[i], 0.24)
        lg.add(lens)
        const visor = new THREE.Mesh(visorGeo, signalBackplateMat)
        visor.position.set(hx, lensYs[i] + 0.02, 0.34)
        lg.add(visor)
      }
    }

    trafficLights.push({ id: sp.id, redMat, amberMat, greenMat })
    root.add(lg)
  }

  // 9. Signature Tesla FSD Electric-Blue Predictive Trajectory Ribbon (Flows directly from car nose!)
  const guidanceMat = new THREE.MeshBasicMaterial({
    map: createTeslaFsdPathTexture(),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  let guidanceMesh: THREE.Mesh | null = null
  let cachedXZ: [number, number][] = []
  let cachedCumDist: number[] = []
  let lastBuiltDistM = -999

  function sampleCachedXZAt(distM: number): [number, number] {
    if (cachedXZ.length === 0) return [0, 0]
    if (distM <= 0) return cachedXZ[0]
    const lastIdx = cachedXZ.length - 1
    if (distM >= cachedCumDist[lastIdx]) return cachedXZ[lastIdx]
    for (let i = 1; i < cachedCumDist.length; i++) {
      if (cachedCumDist[i] >= distM) {
        const segLen = Math.max(0.001, cachedCumDist[i] - cachedCumDist[i - 1])
        const t = (distM - cachedCumDist[i - 1]) / segLen
        return [
          cachedXZ[i - 1][0] + (cachedXZ[i][0] - cachedXZ[i - 1][0]) * t,
          cachedXZ[i - 1][1] + (cachedXZ[i][1] - cachedXZ[i - 1][1]) * t,
        ]
      }
    }
    return cachedXZ[lastIdx]
  }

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

  function findClosestPolylineDist(approxDistM: number, px: number, pz: number): number {
    let bestD = approxDistM
    let bestSq = Number.POSITIVE_INFINITY
    const minSearch = Math.max(0, approxDistM - 90)
    const maxSearch = approxDistM + 90
    for (let i = 1; i < cachedXZ.length; i++) {
      const d0 = cachedCumDist[i - 1]
      const d1 = cachedCumDist[i]
      if (d1 < minSearch || d0 > maxSearch) continue
      const [x0, z0] = cachedXZ[i - 1]
      const [x1, z1] = cachedXZ[i]
      const dx = x1 - x0
      const dz = z1 - z0
      const l2 = dx * dx + dz * dz
      const t = l2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2))
      const qx = x0 + dx * t
      const qz = z0 + dz * t
      const sq = (px - qx) * (px - qx) + (pz - qz) * (pz - qz)
      if (sq < bestSq) {
        bestSq = sq
        bestD = d0 + (d1 - d0) * t
      }
    }
    return bestD
  }

  function updateAheadGuidance(playerDistM: number, playerX?: number, playerZ?: number) {
    // Rebuild smoothly every >= 1.5m so the Tesla Blue ribbon stays seamlessly anchored to the front bumper!
    if (Math.abs(playerDistM - lastBuiltDistM) < 1.5 && guidanceMesh) return
    lastBuiltDistM = playerDistM

    if (guidanceMesh) {
      root.remove(guidanceMesh)
      guidanceMesh.geometry.dispose()
      guidanceMesh = null
    }
    if (cachedXZ.length < 2) return

    const totalLen = cachedCumDist[cachedCumDist.length - 1]
    const anchorDist =
      playerX !== undefined && playerZ !== undefined
        ? findClosestPolylineDist(playerDistM, playerX, playerZ)
        : playerDistM
    const startM = Math.max(0, anchorDist + 1.8)
    const endM = Math.min(totalLen, startM + 72)
    if (endM - startM < 2) return

    const slicePts: [number, number][] = []
    for (let d = startM; d < endM; d += 2.2) {
      slicePts.push(sampleCachedXZAt(d))
    }
    slicePts.push(sampleCachedXZAt(endM))

    if (slicePts.length < 2) return
    const geo = buildRoadRibbonGeometry(slicePts, 1.55, 0.068, 6.0)
    if (geo) {
      guidanceMesh = new THREE.Mesh(geo, guidanceMat)
      root.add(guidanceMesh)
    }
  }

  function applyFsdTheme(isDark: boolean) {
    const p = getFsdPalette(isDark)
    groundMat.color.setHex(p.groundHex)
    sidewalkMat.color.setHex(p.sidewalkHex)
    asphaltMat.color.setHex(p.asphaltHex)
    ghostBuildingMat.color.setHex(p.buildingHex)
    ghostBuildingMat.opacity = p.buildingOpacity
    ghostPlazaMat.color.setHex(p.buildingHex)
    ghostPlazaMat.opacity = Math.min(0.76, p.buildingOpacity + 0.1)
    buildingEdgeMat.color.setHex(p.buildingEdgeHex)
    poleMat.color.setHex(p.poleHex)
    streetLampBulbMat.color.setHex(p.lampBulbHex)
    // Authentic Ontario 3M retroreflective sheeting glows crisply under Tesla LED headlights at night
    const signGlow = isDark ? 0.58 : 0.1
    for (const sm of retroreflectiveSignMats) {
      sm.emissiveIntensity = signGlow
    }
  }

  scene.add(root)
  return {
    root,
    trafficLights,
    streetLampBulbMat,
    applyFsdTheme,
    setRoutePolyline,
    updateAheadGuidance,
  }
}
