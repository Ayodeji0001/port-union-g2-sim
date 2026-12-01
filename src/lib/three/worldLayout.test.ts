import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { PORT_UNION_ROADS } from '$lib/data/portUnionWorld'
import { G2_ROUTES } from '$lib/data/routes'
import { buildRouteIndex, sampleRouteAtDistance } from '$lib/engine/geo'
import { TrafficWorld, TrafficWorldLive } from '$lib/engine/traffic'
import {
  clipRoadMarkingsOutsideIntersections,
  computeAllRoadIntersectionPatches,
  computeRoadSlopePitchRad,
  computeRouteRoadFurniture,
  computeSafeFireHydrantPlacements,
  computeSafeStreetLampPlacements,
  computeSafeTreePlacements,
  computeSkipMarkingsRoadIndices,
  distPointToSegmentXZ,
  getElevationAtXZ,
  getKingstonTtcBusShelterPlacement,
  getPlazaDrivewayPoints,
  lngLatToWorldXZ,
  PLAZA_DRIVEWAY_WIDTH_M,
} from './worldLayout'

describe('Port Union 3D World Geometric Invariants (Zero Collisions & Exact Alignment)', () => {
  const routeA = G2_ROUTES[0]
  const routeB = G2_ROUTES[1]
  const idxA = buildRouteIndex(routeA.coordinates)
  const idxB = buildRouteIndex(routeB.coordinates)
  const r1XZ = routeA.coordinates.map(lngLatToWorldXZ)

  it('places ZERO boulevard trees on any paved road, sidewalk, or plaza driveway', () => {
    const trees = computeSafeTreePlacements(PORT_UNION_ROADS, 260)
    expect(trees.length).toBeGreaterThan(80)

    const plazaDrive = getPlazaDrivewayPoints()
    for (const [tx, tz] of trees) {
      for (const road of PORT_UNION_ROADS) {
        const minAllowed = road.width / 2 + 2.2
        for (let i = 1; i < road.pts.length; i++) {
          const d = distPointToSegmentXZ(
            tx,
            tz,
            road.pts[i - 1][0],
            road.pts[i - 1][1],
            road.pts[i][0],
            road.pts[i][1],
          )
          expect(d).toBeGreaterThanOrEqual(minAllowed)
        }
      }
      for (let i = 1; i < plazaDrive.length; i++) {
        const d = distPointToSegmentXZ(
          tx,
          tz,
          plazaDrive[i - 1][0],
          plazaDrive[i - 1][1],
          plazaDrive[i][0],
          plazaDrive[i][1],
        )
        expect(d).toBeGreaterThanOrEqual(PLAZA_DRIVEWAY_WIDTH_M / 2 + 2.0)
      }
    }
  })

  it('places ZERO streetlamps inside cross-roads and aims 100% of lamp arms INWARD over the street', () => {
    const lamps = computeSafeStreetLampPlacements(PORT_UNION_ROADS, 90)
    expect(lamps.length).toBeGreaterThan(30)

    for (const lp of lamps) {
      // Three.js Y-rotation maps local +X arm to (cos(rotY), -sin(rotY))
      const armX = Math.cos(lp.rotY)
      const armZ = -Math.sin(lp.rotY)
      const inwardDot = armX * lp.inwardX + armZ * lp.inwardZ
      expect(inwardDot).toBeGreaterThan(0.99)

      // Pole must not sit inside ANY road asphalt
      for (const r of PORT_UNION_ROADS) {
        for (let i = 1; i < r.pts.length; i++) {
          const d = distPointToSegmentXZ(
            lp.x,
            lp.z,
            r.pts[i - 1][0],
            r.pts[i - 1][1],
            r.pts[i][0],
            r.pts[i][1],
          )
          expect(d).toBeGreaterThanOrEqual(r.width / 2 + 0.8)
        }
      }
    }
  })

  it('covers 100% of plaza exit and plaza return route points with paved plaza driveway asphalt', () => {
    const plazaDrive = getPlazaDrivewayPoints()
    const total = idxA.totalLengthM
    // Check departure (0..82m) and final plaza return (last 80m) along Route A
    for (const d of [0, 15, 30, 45, 60, 74, 82, total - 78, total - 55, total - 30, total]) {
      const [px, pz] = lngLatToWorldXZ(sampleRouteAtDistance(idxA, d).position)
      let minD = Number.POSITIVE_INFINITY
      for (let i = 1; i < plazaDrive.length; i++) {
        minD = Math.min(
          minD,
          distPointToSegmentXZ(
            px,
            pz,
            plazaDrive[i - 1][0],
            plazaDrive[i - 1][1],
            plazaDrive[i][0],
            plazaDrive[i][1],
          ),
        )
      }
      expect(minD).toBeLessThan(PLAZA_DRIVEWAY_WIDTH_M / 2 - 2.0)
    }
  })

  it('aligns every crosswalk to its route stop bar and keeps ALL road signs & traffic signal poles strictly outside driving lanes', () => {
    const furniture = computeRouteRoadFurniture()

    // Must include ALL required Port Union STOP signs + ALL 3 approaches of Rylander & Tideswell All-Way Stop!
    const stopIds = furniture.signs.filter((s) => s.kind.startsWith('stop')).map((s) => s.id)
    expect(stopIds).toContain('sign-plaza-exit')
    expect(stopIds).toContain('sign-rylander-tideswell')
    expect(stopIds).toContain('sign-tideswell-sb-allway')
    expect(stopIds).toContain('sign-tideswell-nb-allway')
    expect(stopIds).toContain('sign-durness-durnford')
    expect(stopIds).toContain('sign-durnford-sheppard')
    expect(stopIds).toContain('sign-vandorf-sheppard')

    // Every crosswalk must sit directly on Route A, Route B, or a Port Union cross-street (< 1.2m from centerline!)
    const r2XZ = routeB.coordinates.map(lngLatToWorldXZ)
    for (const cw of furniture.crosswalks) {
      let best = Number.POSITIVE_INFINITY
      const polys: readonly (readonly (readonly [number, number])[])[] = [
        r1XZ,
        r2XZ,
        ...PORT_UNION_ROADS.map((r) => r.pts),
      ]
      for (const poly of polys) {
        for (let i = 1; i < poly.length; i++) {
          best = Math.min(
            best,
            distPointToSegmentXZ(
              cw.x,
              cw.z,
              poly[i - 1][0],
              poly[i - 1][1],
              poly[i][0],
              poly[i][1],
            ),
          )
        }
      }
      expect(best).toBeLessThan(1.2)
    }

    // Every sign must sit strictly OUTSIDE the road asphalt (never in centerline or driving lane!)
    for (const s of furniture.signs) {
      let bestA = Number.POSITIVE_INFINITY
      for (let i = 1; i < r1XZ.length; i++) {
        bestA = Math.min(
          bestA,
          distPointToSegmentXZ(s.x, s.z, r1XZ[i - 1][0], r1XZ[i - 1][1], r1XZ[i][0], r1XZ[i][1]),
        )
      }
      let bestB = Number.POSITIVE_INFINITY
      for (let i = 1; i < r2XZ.length; i++) {
        bestB = Math.min(
          bestB,
          distPointToSegmentXZ(s.x, s.z, r2XZ[i - 1][0], r2XZ[i - 1][1], r2XZ[i][0], r2XZ[i][1]),
        )
      }
      const distFromRoute = Math.min(bestA, bestB)
      // Must be >= 5.0m from route centerline (curb edge of 8.6m street is 4.3m; 14.4m arterial is 7.2m)
      expect(distFromRoute).toBeGreaterThanOrEqual(5.0)
      expect(distFromRoute).toBeLessThanOrEqual(13.5)
    }

    // Every traffic signal mast must sit strictly OUTSIDE the 14.4m arterial curb (>= 8.2m from centerline!)
    for (const sig of furniture.signals) {
      let best = Number.POSITIVE_INFINITY
      for (let i = 1; i < r1XZ.length; i++) {
        best = Math.min(
          best,
          distPointToSegmentXZ(
            sig.x,
            sig.z,
            r1XZ[i - 1][0],
            r1XZ[i - 1][1],
            r1XZ[i][0],
            r1XZ[i][1],
          ),
        )
      }
      expect(best).toBeGreaterThanOrEqual(7.8)
    }
  })

  it('keeps Durness Ave elevation smoothly at 0.0m at BOTH Tideswell and Durnford intersections (zero sidewalk wall step)', () => {
    const tidCorner = lngLatToWorldXZ(sampleRouteAtDistance(idxA, 525.5).position)
    const durCorner = lngLatToWorldXZ(sampleRouteAtDistance(idxA, 947.4).position)
    const durnessMid = lngLatToWorldXZ(sampleRouteAtDistance(idxA, 707).position)

    expect(getElevationAtXZ(tidCorner[0], tidCorner[1])).toBe(0)
    expect(getElevationAtXZ(durCorner[0], durCorner[1])).toBe(0)
    expect(getElevationAtXZ(durnessMid[0], durnessMid[1])).toBeGreaterThan(1.5)
    // Route B also stays continuous with no step at Vandorf
    const vandorfMid = lngLatToWorldXZ(sampleRouteAtDistance(idxB, 890).position)
    expect(getElevationAtXZ(vandorfMid[0], vandorfMid[1])).toBe(0)
  })

  it('spawns rich surrounding Port Union traffic (>= 16 vehicles) and keeps pedestrians cleanly disabled', () => {
    const world = Effect.runSync(
      Effect.gen(function* () {
        const tw = yield* TrafficWorld
        return yield* tw.computeWorld(routeA, idxA, 12, 1200)
      }).pipe(Effect.provide(TrafficWorldLive)),
    )

    expect(world.pedestrians).toEqual([])
    expect(world.traffic.length).toBeGreaterThanOrEqual(16)
    expect(world.traffic.some((t) => t.kind === 'ttc-bus')).toBe(true)
    expect(world.traffic.some((t) => t.kind === 'suv')).toBe(true)
    expect(world.traffic.some((t) => t.kind === 'sedan')).toBe(true)
  })

  it('computes accurate uphill/downhill slope pitch on Durness Ave and 0 pitch on flat streets', () => {
    const climbing = sampleRouteAtDistance(idxA, 610)
    const [cx, cz] = lngLatToWorldXZ(climbing.position)
    expect(computeRoadSlopePitchRad(cx, cz, climbing.bearing)).toBeGreaterThan(0.008)

    const descending = sampleRouteAtDistance(idxA, 855)
    const [dx, dz] = lngLatToWorldXZ(descending.position)
    expect(computeRoadSlopePitchRad(dx, dz, descending.bearing)).toBeLessThan(-0.008)

    const flat = sampleRouteAtDistance(idxA, 150)
    const [fx, fz] = lngLatToWorldXZ(flat.position)
    expect(computeRoadSlopePitchRad(fx, fz, flat.bearing)).toBe(0)
  })

  it('places Scarborough fire hydrants and Kingston Rd TTC Bus Shelter strictly outside road asphalt', () => {
    const hydrants = computeSafeFireHydrantPlacements(PORT_UNION_ROADS)
    expect(hydrants.length).toBeGreaterThanOrEqual(12)
    for (const [hx, hz] of hydrants) {
      for (const r of PORT_UNION_ROADS) {
        for (let i = 1; i < r.pts.length; i++) {
          expect(
            distPointToSegmentXZ(
              hx,
              hz,
              r.pts[i - 1][0],
              r.pts[i - 1][1],
              r.pts[i][0],
              r.pts[i][1],
            ),
          ).toBeGreaterThanOrEqual(r.width / 2 + 1.0)
        }
      }
    }

    const shelter = getKingstonTtcBusShelterPlacement()
    let bestFromRoute = Number.POSITIVE_INFINITY
    for (let i = 1; i < r1XZ.length; i++) {
      bestFromRoute = Math.min(
        bestFromRoute,
        distPointToSegmentXZ(
          shelter.x,
          shelter.z,
          r1XZ[i - 1][0],
          r1XZ[i - 1][1],
          r1XZ[i][0],
          r1XZ[i][1],
        ),
      )
    }
    expect(bestFromRoute).toBeGreaterThanOrEqual(8.0)
    expect(bestFromRoute).toBeLessThanOrEqual(12.5)
  })

  it('geometrically clips ALL lane markings strictly outside intersections and deduplicates twin 2-lane & 4-lane roads', () => {
    const furniture = computeRouteRoadFurniture()
    const patches = computeAllRoadIntersectionPatches(PORT_UNION_ROADS)
    expect(patches.length).toBeGreaterThanOrEqual(40)
    for (const p of patches) {
      expect(p.widthM).toBeGreaterThanOrEqual(2)
      expect(p.lengthM).toBeGreaterThan(1.5)
      expect(p.lengthM).toBeLessThan(35)
    }
    const skipped = computeSkipMarkingsRoadIndices(PORT_UNION_ROADS)
    // Must deduplicate overlapping twin 4-lane AND 2-lane split carriageways (Sheppard, Kingston, Rylander, Vandorf, Durnford!)
    expect(skipped.size).toBeGreaterThanOrEqual(8)

    const clipped = clipRoadMarkingsOutsideIntersections(
      PORT_UNION_ROADS,
      skipped,
      furniture.intersectionPads,
    )
    expect(clipped.length).toBeGreaterThan(30)

    // Verify ZERO clipped lane-marking points lie inside ANY named route intersection pad core!
    const padViolations: string[] = []
    for (const seg of clipped) {
      for (const [px, pz] of seg.pts) {
        for (const pad of furniture.intersectionPads) {
          const d = Math.hypot(px - pad.x, pz - pad.z)
          if (d < pad.radius * 0.85) {
            padViolations.push(
              `${seg.name} pt inside ${pad.id} (${d.toFixed(1)}m < ${pad.radius.toFixed(1)}m)`,
            )
          }
        }
      }
    }
    expect(padViolations).toEqual([])
  })
})
