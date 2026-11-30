import { PORT_UNION_BUILDINGS, PORT_UNION_ROADS } from '$lib/data/portUnionWorld'
import { G2_ROUTES } from '$lib/data/routes'
import type { CoordTuple } from '$lib/domain/schema'
import { buildRouteIndex, sampleRouteAtDistance, toRad } from '$lib/engine/geo'

export type WorldRoad = (typeof PORT_UNION_ROADS)[number]

/** Offset a WGS84 point laterally relative to a road bearing (positive = right side of travel) */
function offsetCoordLateral(
  coord: CoordTuple,
  bearingDegrees: number,
  rightMeters: number,
): CoordTuple {
  if (Math.abs(rightMeters) < 0.01) return coord
  const perpRad = toRad((bearingDegrees + 90) % 360)
  const dNorth = Math.cos(perpRad) * rightMeters
  const dEast = Math.sin(perpRad) * rightMeters
  const latRad = toRad(coord[1])
  const dLat = dNorth / 111320
  const dLon = dEast / (111320 * Math.cos(latRad))
  return [coord[0] + dLon, coord[1] + dLat]
}

const ORIGIN_LON = -79.15242
const ORIGIN_LAT = 43.79715
const COS_LAT = Math.cos((ORIGIN_LAT * Math.PI) / 180)

/** Convert WGS84 [lon, lat] to local Three.js Y-up metric coordinates [x (East), z (South)] */
export function lngLatToWorldXZ(coord: CoordTuple): [number, number] {
  const x = (coord[0] - ORIGIN_LON) * 111320 * COS_LAT
  const z = -(coord[1] - ORIGIN_LAT) * 111320
  return [x, z]
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.001, edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * Smooth continuous Port Union elevation profile (Durness Ave has a gentle mid-block uphill crest).
 * Returns strictly 0.0m at BOTH Tideswell Blvd (x=-278) and Durnford Rd (x=+136) so intersecting
 * streets and sidewalks NEVER create concrete step walls!
 */
export function getElevationAtXZ(x: number, z: number): number {
  if (z <= -365 || z >= -245 || x <= -245 || x >= 105) return 0
  // Smooth bell along Durness Ave mid-block (-245..+105), peaking at +2.6m around x=-40
  const rise = smoothstep(-245, -110, x)
  const fall = 1 - smoothstep(10, 105, x)
  const lat = 1 - smoothstep(12, 55, Math.abs(z + 312))
  return 2.6 * rise * fall * lat
}

/**
 * Compute smooth forward pitch angle (radians, positive = nose UP uphill) along a compass bearing.
 * Matches Three.js YXZ Euler rotation.x where local -Z is forward!
 */
export function computeRoadSlopePitchRad(x: number, z: number, bearingDeg: number): number {
  const rad = toRad(bearingDeg)
  const fwdX = Math.sin(rad)
  const fwdZ = -Math.cos(rad)
  const stepM = 1.8
  const yAhead = getElevationAtXZ(x + fwdX * stepM, z + fwdZ * stepM)
  const yBehind = getElevationAtXZ(x - fwdX * stepM, z - fwdZ * stepM)
  const dy = yAhead - yBehind
  if (Math.abs(dy) < 1e-4) return 0
  return Math.atan2(dy, stepM * 2)
}

/** Shortest Euclidean distance from point (px, pz) to segment (x0, z0)-(x1, z1) */
export function distPointToSegmentXZ(
  px: number,
  pz: number,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
): number {
  const dx = x1 - x0
  const dz = z1 - z0
  const l2 = dx * dx + dz * dz
  if (l2 < 1e-6) return Math.hypot(px - x0, pz - z0)
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2))
  return Math.hypot(px - (x0 + t * dx), pz - (z0 + t * dz))
}

function pointInPolygonXZ(
  px: number,
  pz: number,
  ring: readonly (readonly [number, number])[],
): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const zi = ring[i][1]
    const xj = ring[j][0]
    const zj = ring[j][1]
    const intersects = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi
    if (intersects) inside = !inside
  }
  return inside
}

/**
 * Exact 91 Rylander Blvd Plaza Exit & Return Driveway centerline derived directly from Route A [0..2],
 * ensuring 100% paved asphalt coverage with zero grass clipping on both departure and return!
 */
export function getPlazaDrivewayPoints(): readonly [number, number][] {
  const r1 = G2_ROUTES[0].coordinates
  const p0 = lngLatToWorldXZ(r1[0])
  const p1 = lngLatToWorldXZ(r1[1])
  const p2 = lngLatToWorldXZ(r1[2])
  // Extend slightly back into lot (+12m) and slightly into Rylander Blvd (-4m) for seamless junction
  const dxStart = p1[0] - p0[0]
  const dzStart = p1[1] - p0[1]
  const lStart = Math.hypot(dxStart, dzStart) || 1
  const backPt: [number, number] = [
    p0[0] - (dxStart / lStart) * 14,
    p0[1] - (dzStart / lStart) * 14,
  ]

  const dxEnd = p2[0] - p1[0]
  const dzEnd = p2[1] - p1[1]
  const lEnd = Math.hypot(dxEnd, dzEnd) || 1
  const joinPt: [number, number] = [p2[0] + (dxEnd / lEnd) * 3.5, p2[1] + (dzEnd / lEnd) * 3.5]

  return [backPt, p0, p1, p2, joinPt]
}

export const PLAZA_DRIVEWAY_WIDTH_M = 11.2

/** Check whether an (x, z) point lies inside or within `marginM` of any paved road, sidewalk, or plaza lot */
export function isPointNearAnyRoadOrPlaza(
  x: number,
  z: number,
  marginM: number,
  roads: readonly WorldRoad[] = PORT_UNION_ROADS,
  plazaDrivePts: readonly [number, number][] = getPlazaDrivewayPoints(),
): boolean {
  // Plaza parking apron around 91 Rylander Blvd
  if (x > -62 - marginM && x < 78 + marginM && z > -36 - marginM && z < 38 + marginM) {
    return true
  }
  // Plaza driveway ribbon
  const driveHalf = PLAZA_DRIVEWAY_WIDTH_M / 2 + marginM
  for (let i = 1; i < plazaDrivePts.length; i++) {
    if (
      distPointToSegmentXZ(
        x,
        z,
        plazaDrivePts[i - 1][0],
        plazaDrivePts[i - 1][1],
        plazaDrivePts[i][0],
        plazaDrivePts[i][1],
      ) < driveHalf
    ) {
      return true
    }
  }
  // All 80 OSM roads
  for (const r of roads) {
    const hw = r.width / 2 + marginM
    for (let i = 1; i < r.pts.length; i++) {
      if (
        distPointToSegmentXZ(x, z, r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1]) < hw
      ) {
        return true
      }
    }
  }
  return false
}

/** Generate boulevard trees strictly outside ALL roads, sidewalks, plaza driveway, and buildings */
export function computeSafeTreePlacements(
  roads: readonly WorldRoad[] = PORT_UNION_ROADS,
  maxTrees = 260,
): readonly [number, number][] {
  const plazaDrivePts = getPlazaDrivewayPoints()
  const out: [number, number][] = []

  for (const road of roads) {
    const spacing = road.lanes >= 4 ? 34 : 26
    let accum = 12
    for (let i = 1; i < road.pts.length; i++) {
      const [x0, z0] = road.pts[i - 1]
      const [x1, z1] = road.pts[i]
      const seg = Math.hypot(x1 - x0, z1 - z0)
      if (seg < 4) continue
      const rx = -(z1 - z0) / seg
      const rz = (x1 - x0) / seg

      for (let d = accum; d < seg; d += spacing) {
        const t = d / seg
        const px = x0 + (x1 - x0) * t
        const pz = z0 + (z1 - z0) * t
        const offset = road.width / 2 + 4.8
        const candidates: [number, number][] = [[px + rx * offset, pz + rz * offset]]
        if (i % 2 === 0) candidates.push([px - rx * offset, pz - rz * offset])

        for (const [cx, cz] of candidates) {
          if (out.length >= maxTrees) return out
          // Must stay strictly clear of ALL paved roads + sidewalks (+2.4m clearance beyond asphalt!)
          if (isPointNearAnyRoadOrPlaza(cx, cz, 2.4, roads, plazaDrivePts)) continue
          // Keep clear of building interiors
          let insideBuilding = false
          for (const b of PORT_UNION_BUILDINGS) {
            if (b.ring.length >= 3 && pointInPolygonXZ(cx, cz, b.ring)) {
              insideBuilding = true
              break
            }
          }
          if (insideBuilding) continue
          // Avoid overlapping an already placed tree
          if (out.some(([ox, oz]) => Math.hypot(cx - ox, cz - oz) < 7)) continue
          out.push([cx, cz])
        }
      }
      accum = spacing - ((seg - accum) % spacing)
    }
  }
  return out
}

export interface StreetLampPlacement {
  readonly x: number
  readonly z: number
  /** Exact Y-rotation so a local arm extending along +X points INWARD directly over the road center! */
  readonly rotY: number
  /** Unit vector in XZ plane pointing inward toward road center (for bulb placement & unit-test verification) */
  readonly inwardX: number
  readonly inwardZ: number
}

/** Generate galvanized streetlamps strictly outside cross-roads with arms overhanging INWARD over the street */
export function computeSafeStreetLampPlacements(
  roads: readonly WorldRoad[] = PORT_UNION_ROADS,
  maxLamps = 90,
): readonly StreetLampPlacement[] {
  const plazaDrivePts = getPlazaDrivewayPoints()
  const out: StreetLampPlacement[] = []

  for (const road of roads) {
    if (road.width < 8.5) continue
    let accum = 20
    for (let i = 1; i < road.pts.length; i++) {
      const [x0, z0] = road.pts[i - 1]
      const [x1, z1] = road.pts[i]
      const seg = Math.hypot(x1 - x0, z1 - z0)
      if (seg < 6) continue
      const dx = (x1 - x0) / seg
      const dz = (z1 - z0) / seg
      // Right-hand outward normal from road centerline
      const rx = -dz
      const rz = dx

      for (let d = accum; d < seg; d += 54) {
        if (out.length >= maxLamps) return out
        const t = d / seg
        const centerX = x0 + (x1 - x0) * t
        const centerZ = z0 + (z1 - z0) * t
        const px = centerX + rx * (road.width / 2 + 1.25)
        const pz = centerZ + rz * (road.width / 2 + 1.25)

        // Ensure pole never lands inside ANY other cross-road or plaza driveway!
        let hitsCrossRoad = false
        for (const r2 of roads) {
          if (r2 === road) continue
          const hw = r2.width / 2 + 1.4
          for (let j = 1; j < r2.pts.length; j++) {
            if (
              distPointToSegmentXZ(
                px,
                pz,
                r2.pts[j - 1][0],
                r2.pts[j - 1][1],
                r2.pts[j][0],
                r2.pts[j][1],
              ) < hw
            ) {
              hitsCrossRoad = true
              break
            }
          }
          if (hitsCrossRoad) break
        }
        if (hitsCrossRoad) continue

        for (let k = 1; k < plazaDrivePts.length; k++) {
          if (
            distPointToSegmentXZ(
              px,
              pz,
              plazaDrivePts[k - 1][0],
              plazaDrivePts[k - 1][1],
              plazaDrivePts[k][0],
              plazaDrivePts[k][1],
            ) <
            PLAZA_DRIVEWAY_WIDTH_M / 2 + 1.4
          ) {
            hitsCrossRoad = true
            break
          }
        }
        if (hitsCrossRoad) continue

        // Inward vector pointing FROM pole BACK TOWARD road center = (-rx, -rz)
        const inwardX = -rx
        const inwardZ = -rz
        // Three.js rotation around Y maps local +X (1,0,0) -> (cos(rotY), 0, -sin(rotY))
        // So setting rotY = Math.atan2(-inwardZ, inwardX) aligns local +X strictly with (inwardX, inwardZ)!
        const rotY = Math.atan2(-inwardZ, inwardX)

        out.push({ x: px, z: pz, rotY, inwardX, inwardZ })
      }
      accum = 54 - ((seg - accum) % 54)
    }
  }
  return out
}

export interface CrosswalkPlacement {
  readonly id: string
  readonly x: number
  readonly z: number
  readonly coord: CoordTuple
  readonly bearingDeg: number
  readonly roadWidth: number
}

export type RoadSignKind =
  | 'stop'
  | 'stop-all-way'
  | 'max40'
  | 'max60'
  | 'school-zone'
  | 'stop-ahead'
  | 'hill-grade'
  | 'cyclist-share'
  | 'signal-ahead'
  | 'ttc-bus-stop'

export interface RoadSignPlacement {
  readonly id: string
  readonly x: number
  readonly z: number
  readonly coord: CoordTuple
  readonly approachBearingDeg: number
  readonly kind: RoadSignKind
}

export interface TrafficSignalPlacement {
  readonly id: string
  readonly x: number
  readonly z: number
  readonly coord: CoordTuple
  readonly approachBearingDeg: number
  readonly roadWidth: number
}

export interface LaneArrowPlacement {
  readonly id: string
  readonly x: number
  readonly z: number
  readonly bearingDeg: number
  readonly kind: 'straight' | 'right' | 'left'
}

export interface IntersectionPadPlacement {
  readonly id: string
  readonly x: number
  readonly z: number
  readonly radius: number
}

export interface IntersectionRectPatch {
  readonly x: number
  readonly z: number
  readonly widthM: number
  readonly lengthM: number
  /** Y-rotation aligning local +Z along the street segment direction */
  readonly rotY: number
}

/**
 * Compute clean, street-aligned asphalt patches for EVERY road-to-road intersection across
 * the entire Port Union road network (including T-junctions & Plaza Driveway) so yellow centerlines
 * and white lane dashes NEVER cut across each other inside intersections or spill onto sidewalks!
 */
export function computeAllRoadIntersectionPatches(
  roads: readonly WorldRoad[] = PORT_UNION_ROADS,
): readonly IntersectionRectPatch[] {
  interface PolyRoad {
    readonly name: string
    readonly width: number
    readonly pts: readonly (readonly [number, number])[]
  }

  const allRoads: PolyRoad[] = [
    ...roads.map((r) => ({ name: r.name, width: r.width, pts: r.pts })),
    { name: 'Plaza Driveway', width: PLAZA_DRIVEWAY_WIDTH_M, pts: getPlazaDrivewayPoints() },
  ]

  // Helper: 2D segment intersection or near-touch between A=(a0,a1) and B=(b0,b1)
  function findSegCrossing(
    a0: readonly [number, number],
    a1: readonly [number, number],
    b0: readonly [number, number],
    b1: readonly [number, number],
  ): { x: number; z: number; tA: number; tB: number } | null {
    const dax = a1[0] - a0[0]
    const daz = a1[1] - a0[1]
    const dbx = b1[0] - b0[0]
    const dbz = b1[1] - b0[1]
    const denom = dax * dbz - daz * dbx
    if (Math.abs(denom) > 1e-4) {
      const rx = b0[0] - a0[0]
      const rz = b0[1] - a0[1]
      const tA = (rx * dbz - rz * dbx) / denom
      const tB = (rx * daz - rz * dax) / denom
      // Allow tiny 1.5m overshoot at endpoints so slightly gapped OSM T-junctions are still caught!
      const lenA = Math.hypot(dax, daz) || 1
      const lenB = Math.hypot(dbx, dbz) || 1
      const epsA = Math.min(0.35, 1.5 / lenA)
      const epsB = Math.min(0.35, 1.5 / lenB)
      if (tA >= -epsA && tA <= 1 + epsA && tB >= -epsB && tB <= 1 + epsB) {
        const clampedA = Math.max(0, Math.min(1, tA))
        return {
          x: a0[0] + dax * clampedA,
          z: a0[1] + daz * clampedA,
          tA: clampedA,
          tB: Math.max(0, Math.min(1, tB)),
        }
      }
    }
    return null
  }

  // Compute remaining distance along a polyline in + and - direction from segment i at param t
  function armExtents(
    pts: readonly (readonly [number, number])[],
    segIdx: number,
    t: number,
  ): readonly [number, number] {
    const segLen = Math.hypot(
      pts[segIdx][0] - pts[segIdx - 1][0],
      pts[segIdx][1] - pts[segIdx - 1][1],
    )
    let neg = segLen * t
    for (let k = segIdx - 1; k >= 1; k--) {
      neg += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])
      if (neg > 18) break
    }
    let pos = segLen * (1 - t)
    for (let k = segIdx + 1; k < pts.length; k++) {
      pos += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])
      if (pos > 18) break
    }
    return [neg, pos]
  }

  const patches: IntersectionRectPatch[] = []
  const seenKeys = new Set<string>()

  for (let i = 0; i < allRoads.length; i++) {
    const rA = allRoads[i]
    for (let j = i + 1; j < allRoads.length; j++) {
      const rB = allRoads[j]
      for (let sa = 1; sa < rA.pts.length; sa++) {
        const a0 = rA.pts[sa - 1]
        const a1 = rA.pts[sa]
        const lenA = Math.hypot(a1[0] - a0[0], a1[1] - a0[1])
        if (lenA < 1) continue
        const uxA = (a1[0] - a0[0]) / lenA
        const uzA = (a1[1] - a0[1]) / lenA

        for (let sb = 1; sb < rB.pts.length; sb++) {
          const b0 = rB.pts[sb - 1]
          const b1 = rB.pts[sb]
          const lenB = Math.hypot(b1[0] - b0[0], b1[1] - b0[1])
          if (lenB < 1) continue
          const uxB = (b1[0] - b0[0]) / lenB
          const uzB = (b1[1] - b0[1]) / lenB

          const dot = Math.abs(uxA * uxB + uzA * uzB)
          // Only patch genuine angular crossings (>= 22°), not collinear same-street segments!
          if (dot > Math.cos((22 * Math.PI) / 180)) continue

          const cross = findSegCrossing(a0, a1, b0, b1)
          if (!cross) continue

          const key = `${Math.round(cross.x / 3)},${Math.round(cross.z / 3)},${Math.min(i, j)},${Math.max(i, j)}`
          if (seenKeys.has(key)) continue
          seenKeys.add(key)

          const sinTheta = Math.max(0.55, Math.sqrt(Math.max(0, 1 - dot * dot)))
          const [negA, posA] = armExtents(rA.pts, sa, cross.tA)
          const [negB, posB] = armExtents(rB.pts, sb, cross.tB)

          const reachA = rB.width / 2 / sinTheta + 0.85
          const reachB = rA.width / 2 / sinTheta + 0.85

          // Patch along Road A strictly within Road A's outer curb lines and existing arms
          const aBack = Math.min(negA + 0.25, reachA)
          const aFwd = Math.min(posA + 0.25, reachA)
          const aLen = aBack + aFwd
          if (aLen > 1.5) {
            const aShift = (aFwd - aBack) / 2
            patches.push({
              x: cross.x + uxA * aShift,
              z: cross.z + uzA * aShift,
              widthM: Math.max(2, rA.width - 0.16),
              lengthM: aLen,
              rotY: Math.atan2(uxA, uzA),
            })
          }

          // Patch along Road B strictly within Road B's outer curb lines and existing arms
          const bBack = Math.min(negB + 0.25, reachB)
          const bFwd = Math.min(posB + 0.25, reachB)
          const bLen = bBack + bFwd
          if (bLen > 1.5) {
            const bShift = (bFwd - bBack) / 2
            patches.push({
              x: cross.x + uxB * bShift,
              z: cross.z + uzB * bShift,
              widthM: Math.max(2, rB.width - 0.16),
              lengthM: bLen,
              rotY: Math.atan2(uxB, uzB),
            })
          }
        }
      }
    }
  }

  return patches
}

/**
 * Detect redundant shallow-angle overlapping OSM split-carriageway roads (e.g., duplicate Sheppard/Kingston
 * divided-boulevard ribbons) whose asphalt should still render, but whose overlapping second set of
 * double-yellow centerlines should be skipped so lane stripes never form an X across the roadway!
 */
export function computeSkipMarkingsRoadIndices(
  roads: readonly WorldRoad[] = PORT_UNION_ROADS,
): ReadonlySet<number> {
  const skip = new Set<number>()
  const roadLen = (r: WorldRoad) => {
    let total = 0
    for (let i = 1; i < r.pts.length; i++) {
      total += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1])
    }
    return total
  }
  const lengths = roads.map(roadLen)

  for (let i = 0; i < roads.length; i++) {
    const rA = roads[i]
    if (rA.lanes < 4 || rA.pts.length < 2) continue
    const midIdx = Math.floor(rA.pts.length / 2)
    const p0 = rA.pts[Math.max(0, midIdx - 1)]
    const p1 = rA.pts[midIdx]
    const mx = (p0[0] + p1[0]) / 2
    const mz = (p0[1] + p1[1]) / 2
    const lA = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1
    const uxA = (p1[0] - p0[0]) / lA
    const uzA = (p1[1] - p0[1]) / lA

    for (let j = 0; j < roads.length; j++) {
      if (i === j || skip.has(j)) continue
      const rB = roads[j]
      if (rB.lanes < 4 || rB.name !== rA.name) continue
      // Keep the longer (or lower-index on tie) primary carriageway markings; skip the shorter overlapping twin!
      if (lengths[j] < lengths[i] - 0.5 || (Math.abs(lengths[j] - lengths[i]) <= 0.5 && j > i)) {
        continue
      }
      for (let sb = 1; sb < rB.pts.length; sb++) {
        const b0 = rB.pts[sb - 1]
        const b1 = rB.pts[sb]
        const d = distPointToSegmentXZ(mx, mz, b0[0], b0[1], b1[0], b1[1])
        if (d < rA.width * 0.72) {
          const lB = Math.hypot(b1[0] - b0[0], b1[1] - b0[1]) || 1
          const dot = Math.abs((uxA * (b1[0] - b0[0]) + uzA * (b1[1] - b0[1])) / lB)
          if (dot > Math.cos((32 * Math.PI) / 180)) {
            skip.add(i)
            break
          }
        }
      }
      if (skip.has(i)) break
    }
  }

  return skip
}

export interface RouteRoadFurniture {
  readonly crosswalks: readonly CrosswalkPlacement[]
  readonly signs: readonly RoadSignPlacement[]
  readonly signals: readonly TrafficSignalPlacement[]
  readonly arrows: readonly LaneArrowPlacement[]
  readonly intersectionPads: readonly IntersectionPadPlacement[]
}

/**
 * Compute EVERY crosswalk, STOP bar, STOP sign, MAXIMUM 40/60 sign, traffic signal mast,
 * intersection asphalt pad, and painted turn arrow DIRECTLY from the exact Route A & Route B
 * polylines — guaranteeing 0m misalignment and 0 signs/poles inside driving lanes!
 */
export function computeRouteRoadFurniture(): RouteRoadFurniture {
  const routeA = G2_ROUTES[0]
  const routeB = G2_ROUTES[1]
  const idxA = buildRouteIndex(routeA.coordinates)
  const idxB = buildRouteIndex(routeB.coordinates)

  const crosswalks: CrosswalkPlacement[] = []
  const signs: RoadSignPlacement[] = []
  const signals: TrafficSignalPlacement[] = []
  const arrows: LaneArrowPlacement[] = []
  const intersectionPads: IntersectionPadPlacement[] = []

  const addStopApproach = (
    id: string,
    idx: ReturnType<typeof buildRouteIndex>,
    stopDistM: number,
    roadWidth: number,
    signKind: 'stop' | 'stop-all-way' | 'signal',
    turnArrow?: 'left' | 'right',
    laneOffsetM = 2.15,
  ) => {
    // Sample strictly on the DEAD-STRAIGHT approach (stopDistM - 6m) so the crosswalk, white STOP bar,
    // and STOP sign are 100% perpendicular to the street (never crooked inside the intersection curve!).
    // Project +6.5m straight ahead from stopDistM for the crosswalk center: since roadBuilder.ts paints
    // the 0.56m white STOP bar 2.5m BEHIND the crosswalk center, the stop bar sits at stopDistM + 4.0m,
    // placing its rear edge ~1.60m cleanly AHEAD of the 4.25m Tesla's front bumper (+2.125m) and >=3.2m before crosswalk!
    const stopSample = sampleRouteAtDistance(idx, stopDistM)
    const straightApproach = sampleRouteAtDistance(idx, Math.max(0, stopDistM - 3))
    const straightBrg = straightApproach.bearing
    const forwardAxisBrg = (straightBrg + 270) % 360
    const cwCoord = offsetCoordLateral(stopSample.position, forwardAxisBrg, 6.5)
    const barCoord = offsetCoordLateral(stopSample.position, forwardAxisBrg, 4.0)
    const [cx, cz] = lngLatToWorldXZ(cwCoord)
    crosswalks.push({
      id: `cw-${id}`,
      x: cx,
      z: cz,
      coord: cwCoord,
      bearingDeg: straightBrg,
      roadWidth,
    })

    // Place STOP sign right beside the white stop bar (or far-side traffic signal) strictly OUTSIDE the curb!
    if (signKind === 'signal') {
      const aheadCoord = offsetCoordLateral(cwCoord, forwardAxisBrg, 26)
      const sigCoord = offsetCoordLateral(aheadCoord, straightBrg, roadWidth / 2 + 2.2)
      const [sx, sz] = lngLatToWorldXZ(sigCoord)
      signals.push({
        id: `sig-${id}`,
        x: sx,
        z: sz,
        coord: sigCoord,
        approachBearingDeg: straightBrg,
        roadWidth,
      })
    } else {
      const signCoord = offsetCoordLateral(barCoord, straightBrg, roadWidth / 2 + 1.35)
      const [sx, sz] = lngLatToWorldXZ(signCoord)
      signs.push({
        id: `sign-${id}`,
        x: sx,
        z: sz,
        coord: signCoord,
        approachBearingDeg: straightBrg,
        kind: signKind,
      })
    }

    // Painted turn arrow directly centered in the approaching player's driving lane 12m before stop bar!
    if (turnArrow && stopDistM > 20) {
      const arrowSample = sampleRouteAtDistance(idx, stopDistM - 12)
      const arrowCoord = offsetCoordLateral(arrowSample.position, arrowSample.bearing, laneOffsetM)
      const [ax, az] = lngLatToWorldXZ(arrowCoord)
      arrows.push({
        id: `arrow-${id}`,
        x: ax,
        z: az,
        bearingDeg: arrowSample.bearing,
        kind: turnArrow,
      })
    }

    // Clean asphalt intersection pad centered at corner vertex (stopDistM + 16m) so cross-street lines never slice crosswalks
    const cornerSample = sampleRouteAtDistance(idx, Math.min(idx.totalLengthM - 1, stopDistM + 16))
    const [ix, iz] = lngLatToWorldXZ(cornerSample.position)
    intersectionPads.push({
      id: `pad-${id}`,
      x: ix,
      z: iz,
      radius: roadWidth * 0.72,
    })
  }

  // 1. All Route A stop bars, crosswalks, signs & signals (aligned strictly to stop checkpoints!)
  addStopApproach('plaza-exit', idxA, 70, 10.4, 'stop', 'left', 1.35)
  addStopApproach('rylander-tideswell', idxA, 244, 8.6, 'stop-all-way', 'right', 2.15)
  addStopApproach('durness-durnford', idxA, 931, 8.6, 'stop', 'right', 2.15)
  addStopApproach('durnford-sheppard', idxA, 1110, 8.6, 'stop', 'right', 2.15)
  addStopApproach('sheppard-kingston', idxA, 1516, 14.4, 'signal', 'right', 5.35)

  // Kingston -> Rylander right-turn traffic signal (aligned strictly to straight Kingston Rd approach!)
  const kingRylBase = sampleRouteAtDistance(idxA, 1809)
  const kingRylBrg = sampleRouteAtDistance(idxA, 1799).bearing
  const kingRylCwCoord = offsetCoordLateral(kingRylBase.position, (kingRylBrg + 270) % 360, 5.75)
  const [krCwX, krCwZ] = lngLatToWorldXZ(kingRylCwCoord)
  crosswalks.push({
    id: 'cw-kingston-rylander',
    x: krCwX,
    z: krCwZ,
    coord: kingRylCwCoord,
    bearingDeg: kingRylBrg,
    roadWidth: 14.4,
  })
  // Far-right corner STRAIGHT AHEAD across Rylander Blvd (clear of both Kingston Rd and Rylander Blvd!)
  const krAhead = offsetCoordLateral(kingRylCwCoord, (kingRylBrg + 270) % 360, 29)
  const krSigCoord = offsetCoordLateral(krAhead, kingRylBrg, 14.4 / 2 + 2.4)
  const [krSx, krSz] = lngLatToWorldXZ(krSigCoord)
  signals.push({
    id: 'sig-kingston-rylander',
    x: krSx,
    z: krSz,
    coord: krSigCoord,
    approachBearingDeg: kingRylBrg,
    roadWidth: 14.4,
  })
  const krArrowSample = sampleRouteAtDistance(idxA, 1795)
  const [krAx, krAz] = lngLatToWorldXZ(
    offsetCoordLateral(krArrowSample.position, krArrowSample.bearing, 5.35),
  )
  arrows.push({
    id: 'arrow-kingston-rylander',
    x: krAx,
    z: krAz,
    bearingDeg: krArrowSample.bearing,
    kind: 'right',
  })
  const krCorner = lngLatToWorldXZ(sampleRouteAtDistance(idxA, 1829).position)
  intersectionPads.push({
    id: 'pad-kingston-rylander',
    x: krCorner[0],
    z: krCorner[1],
    radius: 9.2,
  })

  // Tideswell -> Durness clean intersection pad
  const tidDurCorner = lngLatToWorldXZ(sampleRouteAtDistance(idxA, 525.5).position)
  intersectionPads.push({
    id: 'pad-tideswell-durness',
    x: tidDurCorner[0],
    z: tidDurCorner[1],
    radius: 5.6,
  })

  // 2. Route B unique stop & clean Tideswell -> Vandorf intersection pad!
  addStopApproach('vandorf-sheppard', idxB, 1058, 8.6, 'stop', 'right', 2.15)
  const tidVanCorner = lngLatToWorldXZ(sampleRouteAtDistance(idxB, 902).position)
  intersectionPads.push({
    id: 'pad-tideswell-vandorf',
    x: tidVanCorner[0],
    z: tidVanCorner[1],
    radius: 5.8,
  })

  // 3. Authentic Ontario Regulatory & Warning Signs strictly on the RIGHT curb verge!
  const addCurbSign = (
    id: string,
    idx: ReturnType<typeof buildRouteIndex>,
    distM: number,
    roadWidth: number,
    kind: RoadSignKind,
  ) => {
    const s = sampleRouteAtDistance(idx, distM)
    const coord = offsetCoordLateral(s.position, s.bearing, roadWidth / 2 + 1.45)
    const [x, z] = lngLatToWorldXZ(coord)
    signs.push({ id, x, z, coord, approachBearingDeg: s.bearing, kind })
  }

  // Regulatory MAXIMUM 40 / 60 speed signs
  addCurbSign('max40-rylander-west', idxA, 130, 8.6, 'max40')
  addCurbSign('max40-tideswell-north', idxA, 325, 8.6, 'max40')
  addCurbSign('max40-durness-east', idxA, 595, 8.6, 'max40')
  addCurbSign('max60-sheppard-east', idxA, 1188, 14.4, 'max60')
  addCurbSign('max60-kingston-sw', idxA, 1628, 14.4, 'max60')
  addCurbSign('max40-rylander-return', idxA, 2018, 8.6, 'max40')

  // Ontario Warning & G2 Exam Context Signs (Stop Ahead, School Zone 40, Uphill Grade, Cyclist 1m, Signal Ahead, TTC 86 Bus Stop!)
  addCurbSign('warn-stop-ahead-tideswell', idxA, 190, 8.6, 'stop-ahead')
  addCurbSign('warn-school-zone-tideswell', idxA, 365, 8.6, 'school-zone')
  addCurbSign('warn-hill-grade-durness', idxA, 645, 8.6, 'hill-grade')
  addCurbSign('warn-stop-ahead-durnford', idxA, 885, 8.6, 'stop-ahead')
  addCurbSign('warn-cyclist-share-sheppard', idxA, 1238, 14.4, 'cyclist-share')
  addCurbSign('warn-signal-ahead-kingston', idxA, 1448, 14.4, 'signal-ahead')
  addCurbSign('ttc-bus-stop-kingston', idxA, 1678, 14.4, 'ttc-bus-stop')
  addCurbSign('warn-signal-ahead-rylander', idxA, 1753, 14.4, 'signal-ahead')
  // Route B dedicated Vandorf St & Extended Sheppard Ontario signs
  addCurbSign('max40-vandorf-east', idxB, 929, 8.6, 'max40')
  addCurbSign('warn-hill-grade-vandorf', idxB, 959, 8.6, 'hill-grade')
  addCurbSign('warn-stop-ahead-vandorf', idxB, 1019, 8.6, 'stop-ahead')
  addCurbSign('max60-sheppard-vandorf', idxB, 1127, 14.4, 'max60')
  addCurbSign('warn-cyclist-share-route-b', idxB, 1217, 14.4, 'cyclist-share')

  // Straight lane arrow mid-Sheppard Ave E right curb lane
  const shepStraight = sampleRouteAtDistance(idxA, 1288)
  const [ssx, ssz] = lngLatToWorldXZ(
    offsetCoordLateral(shepStraight.position, shepStraight.bearing, 5.35),
  )
  arrows.push({
    id: 'arrow-sheppard-straight',
    x: ssx,
    z: ssz,
    bearingDeg: shepStraight.bearing,
    kind: 'straight',
  })

  return { crosswalks, signs, signals, arrows, intersectionPads }
}

/** Generate iconic Scarborough red fire hydrants cleanly on residential curbs (strictly outside all roads!) */
export function computeSafeFireHydrantPlacements(
  roads: readonly WorldRoad[] = PORT_UNION_ROADS,
  maxHydrants = 24,
): readonly [number, number][] {
  const plazaDrivePts = getPlazaDrivewayPoints()
  const out: [number, number][] = []

  for (const road of roads) {
    if (road.width < 8.0) continue
    let accum = 34
    for (let i = 1; i < road.pts.length; i++) {
      const [x0, z0] = road.pts[i - 1]
      const [x1, z1] = road.pts[i]
      const seg = Math.hypot(x1 - x0, z1 - z0)
      if (seg < 12) continue
      const rx = -(z1 - z0) / seg
      const rz = (x1 - x0) / seg
      for (let d = accum; d < seg; d += 92) {
        if (out.length >= maxHydrants) return out
        const t = d / seg
        const hx = x0 + (x1 - x0) * t + rx * (road.width / 2 + 1.45)
        const hz = z0 + (z1 - z0) * t + rz * (road.width / 2 + 1.45)
        if (isPointNearAnyRoadOrPlaza(hx, hz, 1.15, roads, plazaDrivePts)) continue
        if (out.some(([ox, oz]) => Math.hypot(hx - ox, hz - oz) < 35)) continue
        out.push([hx, hz])
      }
      accum = 92 - ((seg - accum) % 92)
    }
  }
  return out
}

export interface BusShelterPlacement {
  readonly x: number
  readonly z: number
  readonly bearingDeg: number
}

/** Exact glass-and-steel Toronto TTC Bus Shelter on Kingston Rd right where TTC Bus 86 pauses! */
export function getKingstonTtcBusShelterPlacement(): BusShelterPlacement {
  const idxA = buildRouteIndex(G2_ROUTES[0].coordinates)
  const stopSample = sampleRouteAtDistance(idxA, 1688)
  const shelterCoord = offsetCoordLateral(stopSample.position, stopSample.bearing, 14.4 / 2 + 2.35)
  const [x, z] = lngLatToWorldXZ(shelterCoord)
  return { x, z, bearingDeg: stopSample.bearing }
}
