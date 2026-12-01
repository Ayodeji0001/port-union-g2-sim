import type { G2Route } from '../domain/schema'
import { haversineM } from './geo'
import { type SimFrame, selectBannerCheckpoint } from './simulation'
import type { WorldSnapshot } from './traffic'

export type ScenarioTone = 'danger' | 'warning' | 'info' | 'success'

export type ScenarioIcon =
  | 'stop'
  | 'all-way'
  | 'signal'
  | 'bus'
  | 'cyclist'
  | 'school'
  | 'hill'
  | 'lane-change'
  | 'parked-car'
  | 'speed-drop'
  | 'yield'
  | 'park'

export interface ScenarioCue {
  readonly id: string
  readonly icon: ScenarioIcon
  readonly tone: ScenarioTone
  readonly signLabel: string
  readonly headline: string
  readonly action: string
}

/**
 * Pure real-time Ontario G2 Scenario Coach:
 * Surfaces the highest-priority road sign, traffic signal, or hazard directly ahead of the driver
 * along with the exact G2 exam action required to pass cleanly (no deductions).
 */
export function evaluateScenarioCue(
  route: G2Route,
  frame: SimFrame,
  world: WorldSnapshot,
): ScenarioCue | null {
  const d = frame.distanceM
  const bannerCp = selectBannerCheckpoint(frame)
  const isRouteA = route.id === 'durness-hill-loop'

  // 0. Live Step-by-Step Parallel Park & Three-Point Turn Choreography (Always Highest Priority During Maneuver!)
  if (frame.activeManeuver) {
    const m = frame.activeManeuver
    const isPass = m.badgeLabel === '180° PASS' || m.badgeLabel === 'STEP 4/5'
    return {
      id: `maneuver-live-${frame.activeCheckpoint.kind}-${m.badgeLabel}`,
      icon: frame.activeCheckpoint.kind === 'parallel-park' ? 'park' : 'yield',
      tone: isPass ? 'success' : 'info',
      signLabel: m.badgeLabel,
      headline: m.stepLabel,
      action: m.stepAction,
    }
  }

  // 1. Live Critical Red/Amber Traffic Signal & TTC 86 Bus Hazards (Highest Priority — Auto-Fail Prevention!)
  const skSignal = world.props.find((p) => p.id === 'light-sheppard-kingston')
  const skDist = isRouteA ? 1516 : 1947
  if (d >= skDist - 78 && d <= skDist + 14) {
    const light = skSignal?.lightState ?? 'red'
    if (light !== 'green') {
      return {
        id: 'signal-sheppard-red',
        icon: 'signal',
        tone: 'danger',
        signLabel: light === 'amber' ? 'AMBER' : 'RED LIGHT',
        headline:
          light === 'amber'
            ? 'Traffic Light Turning Amber · Prepare to Stop'
            : 'Red Signal · Full Stop Behind White Bar',
        action: 'Hold behind stop bar · Scan crosswalk & Kingston traffic',
      }
    }
  }

  const rylReturnDist = isRouteA ? 1833 : 2264
  if (world.nearbyAlert && d < rylReturnDist - 42) {
    const isStopped = world.nearbyAlert.toLowerCase().includes('slow')
    return {
      id: 'hazard-ttc-bus',
      icon: 'bus',
      tone: 'danger',
      signLabel: 'TTC 86',
      headline: isStopped
        ? 'TTC Bus Stopping at Shelter Ahead'
        : 'TTC Bus in Right Curb Lane Ahead',
      action: 'Maintain ≥3s following gap · Never pass blindly or tailgate',
    }
  }

  // Check if the Sheppard Ave E road cyclist is directly AHEAD (or right alongside) within 55m (never far behind!)
  const cyclist = world.traffic.find((a) => a.kind === 'cyclist')
  if (cyclist) {
    const shepMin = isRouteA ? 1125 : 1075
    const shepMax = isRouteA ? 1508 : 1938
    if (d >= shepMin && d <= shepMax) {
      const distToCyclist = haversineM(frame.position, cyclist.position)
      const rad = (frame.bearing * Math.PI) / 180
      const dEast =
        (cyclist.position[0] - frame.position[0]) * 111320 * Math.cos((43.8 * Math.PI) / 180)
      const dNorth = (cyclist.position[1] - frame.position[1]) * 111320
      const aheadDot = dEast * Math.sin(rad) + dNorth * Math.cos(rad)
      if (distToCyclist < 55 && aheadDot > -4) {
        return {
          id: 'hazard-cyclist',
          icon: 'cyclist',
          tone: 'warning',
          signLabel: '1m BIKE',
          headline: 'Road Cyclist Along Curb Ahead',
          action: 'Ontario 1-metre passing law · Scan mirror & leave full clearance',
        }
      }
    }
  }

  // Check if actively bypassing a curb-parked vehicle (door-zone clearance!)
  // Suppress right while approaching parallel-park so PARALLEL -> STEP 1/5 flows seamlessly
  const approachingParallelPark =
    frame.nextCheckpoint?.kind === 'parallel-park' && frame.distanceToNextM <= 26
  if (!approachingParallelPark) {
    for (const parked of world.traffic) {
      if (!parked.isParked) continue
      const distToParked = haversineM(frame.position, parked.position)
      if (!frame.isDwelling && distToParked < 22 && frame.speedKmh > 2) {
        return {
          id: 'hazard-parked-door-zone',
          icon: 'parked-car',
          tone: 'warning',
          signLabel: 'DOOR ZONE',
          headline: 'Passing Curb-Parked Vehicle',
          action: 'Keep ≥1m side clearance · Watch for opening doors & oncoming flow',
        }
      }
    }
  }

  // 2. Green Traffic Signal Departure at Sheppard x Kingston
  if (d >= skDist - 78 && d <= skDist + 14) {
    return {
      id: 'signal-sheppard-green',
      icon: 'signal',
      tone: 'success',
      signLabel: 'GREEN',
      headline: 'Green Light · Turn Right onto Kingston Rd',
      action: 'Check right blind spot for cyclists · Enter curb lane & build to 60',
    }
  }

  // 3. Speed-Drop Trap: 60 km/h Kingston Rd -> 40 km/h Rylander Blvd
  if (d >= rylReturnDist - 68 && d <= rylReturnDist + 48) {
    return {
      id: 'trap-speed-drop',
      icon: 'speed-drop',
      tone: 'warning',
      signLabel: '60 → 40',
      headline: 'Green Signal · Speed Drop Trap Ahead',
      action: 'Mirror → Right Signal → Blind Spot · Shed speed cleanly to 40 on Rylander',
    }
  }

  // 4. Ontario School Zone 40 km/h on Tideswell Blvd
  if (d >= 295 && d <= 415) {
    return {
      id: 'sign-school-zone',
      icon: 'school',
      tone: 'warning',
      signLabel: 'SCHOOL 40',
      headline: 'School & Residential Zone · Max 40 km/h',
      action: 'Hold steady 38–40 km/h · Scan driveways & check rearview mirror every 5–8s',
    }
  }

  // 5. Checkpoint-Specific Sign & Maneuver Gotchas
  if (bannerCp.id.endsWith('rylander-exit') && d >= 18) {
    return {
      id: 'sign-plaza-stop',
      icon: 'stop',
      tone: 'danger',
      signLabel: 'STOP',
      headline: 'Plaza Exit · Stop BEFORE Sidewalk Edge',
      action: 'Hold full 3 seconds behind white bar · Scan Left → Right → Left before turning',
    }
  }

  if (bannerCp.id.endsWith('tideswell-right')) {
    const secs = frame.isDwelling ? Math.max(1, Math.ceil(frame.dwellRemainingSec)) : 3
    return {
      id: 'sign-all-way-stop',
      icon: 'all-way',
      tone: 'danger',
      signLabel: frame.isDwelling ? `ALL WAY · ${secs}s` : 'ALL WAY',
      headline: frame.isDwelling
        ? `All-Way Stop · Wait ${secs}s · Cross Traffic Clearing`
        : 'All-Way Stop Ahead · Full 3-Sec Stop Behind Bar',
      action: frame.isDwelling
        ? 'Yield to earlier cross-traffic SUV · Confirm yielding car stops, then turn right'
        : 'First to stop goes first · Check right blind spot & turn tight into right lane',
    }
  }

  if (bannerCp.id.endsWith('durnford-left')) {
    return {
      id: 'sign-durnford-stop',
      icon: 'stop',
      tone: 'danger',
      signLabel: 'STOP',
      headline: 'T-Intersection Stop · Turn Right on Durnford South',
      action: 'Complete 3s stop behind white line · Turn right for 3-point turn',
    }
  }

  if (bannerCp.id.endsWith('sheppard-right')) {
    if (d > bannerCp.distanceM + 14) {
      return {
        id: 'arterial-sheppard-cruise',
        icon: 'speed-drop',
        tone: 'info',
        signLabel: 'MAX 60',
        headline: 'Sheppard Ave E · Hold 60 km/h in Right Lane',
        action: 'Stay centered in curb lane · Check rearview mirror every 5–8s',
      }
    }
    return {
      id: 'sign-sheppard-merge',
      icon: 'stop',
      tone: 'danger',
      signLabel: 'STOP → 60',
      headline: 'Stop Behind Bar · Merge onto 60 km/h Arterial',
      action: 'Wait for safe gap · Enter rightmost curb lane first, then build to 60',
    }
  }

  if (bannerCp.kind === 'uphill-park') {
    return {
      id: 'maneuver-uphill-park',
      icon: 'hill',
      tone: 'info',
      signLabel: 'HILL PARK',
      headline: 'Uphill Grade w/ Curb · Wheels HARD LEFT',
      action: 'Stop ≤30 cm from curb · Steer away from curb ("Up, Up & Away") + P + E-Brake',
    }
  }

  if (bannerCp.kind === 'parallel-park') {
    return {
      id: 'maneuver-parallel-park',
      icon: 'park',
      tone: 'info',
      signLabel: 'PARALLEL',
      headline: 'Parallel Park · Look Out Rear Window',
      action: 'Signal right · Never camera-only · Finish ≤30 cm from curb + P + E-Brake',
    }
  }

  if (bannerCp.kind === 'three-point-turn') {
    return {
      id: 'maneuver-three-point',
      icon: 'yield',
      tone: 'info',
      signLabel: '3-PT TURN',
      headline: 'Three-Point Turn · Stop at Right Curb First',
      action: 'Signal left + 360° check · Look out rear window in Reverse · Never touch curb',
    }
  }

  if (
    frame.activeCheckpoint.kind === 'lane-change' &&
    frame.signal === 'right' &&
    !frame.isDwelling
  ) {
    return {
      id: 'maneuver-lane-change-return',
      icon: 'lane-change',
      tone: 'info',
      signLabel: 'M·S·B RIGHT',
      headline: 'Return to Right Driving Lane at 60 km/h',
      action: 'Mirror → Right Signal → Right Blind Spot · Smoothly glide back right',
    }
  }

  if (bannerCp.kind === 'lane-change') {
    return {
      id: 'maneuver-lane-change',
      icon: 'lane-change',
      tone: 'info',
      signLabel: 'M·S·B 60',
      headline: 'Lane Change Left & Return Right at 60 km/h',
      action: 'Never brake while changing · Mirror → Signal → Shoulder Check both ways',
    }
  }

  if (bannerCp.kind === 'turn-left' && bannerCp.laneScene === 'left-turn-yield') {
    return {
      id: 'sign-left-yield',
      icon: 'yield',
      tone: 'warning',
      signLabel: 'YIELD LEFT',
      headline: 'Yield to Oncoming Traffic · Wheels STRAIGHT',
      action: 'Never pre-turn wheels left while waiting · Enter DriveTest lot at ≤15 km/h',
    }
  }

  if (bannerCp.kind === 'arrive-park') {
    return {
      id: 'maneuver-final-park',
      icon: 'park',
      tone: 'success',
      signLabel: 'FINAL BAY',
      headline: 'Final DriveTest Bay · Center Between Lines',
      action: 'Signal into bay · Stop before curb · Shift Park (P) + engage E-Brake',
    }
  }

  if (bannerCp.kind === 'depart' && frame.isDwelling) {
    return {
      id: 'maneuver-depart',
      icon: 'park',
      tone: 'info',
      signLabel: '360° SCAN',
      headline: 'Departing 91 Rylander Plaza Bay',
      action: 'Full 360° scan, release E-Brake, creep along right aisle at ≤15 km/h',
    }
  }

  return null
}
