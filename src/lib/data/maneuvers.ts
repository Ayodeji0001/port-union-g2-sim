import type { Gear, ManeuverGuideId } from '../domain/schema'

export interface ManeuverStep {
  readonly title: string
  readonly action: string
  readonly wheelAngleDeg: number
  readonly gear: Gear
  readonly signal: 'left' | 'right' | 'none'
  readonly carX: number
  readonly carY: number
  readonly carAngleDeg: number
  readonly callout: string
}

export interface ManeuverGuide {
  readonly id: ManeuverGuideId
  readonly title: string
  readonly subtitle: string
  readonly portUnionSpot: string
  readonly autoFailRule: string
  readonly steps: readonly ManeuverStep[]
}

export const MANEUVER_GUIDES: Readonly<Record<ManeuverGuideId, ManeuverGuide>> = {
  'uphill-park': {
    id: 'uphill-park',
    title: 'Uphill Parking (With Curb)',
    subtitle: 'The Port Union Special · Almost Always Tested',
    portUnionSpot: 'Durness Ave or Vandorf St (sloped curbs)',
    autoFailRule: 'Turning wheels RIGHT (toward curb) or forgetting the Parking Brake.',
    steps: [
      {
        title: '1. Signal & Pull Close to Curb',
        action:
          'Mirror → Right Signal → Right Blind Spot. Stop parallel within 30 cm (1 ft) of the right curb.',
        wheelAngleDeg: 0,
        gear: 'D',
        signal: 'right',
        carX: 168,
        carY: 138,
        carAngleDeg: 0,
        callout: '≤ 30 cm from curb',
      },
      {
        title: '2. Turn Wheels HARD LEFT',
        action: 'Steer all the way LEFT (away from curb). Remember: "Up, Up, and Away!"',
        wheelAngleDeg: -34,
        gear: 'N',
        signal: 'none',
        carX: 168,
        carY: 138,
        carAngleDeg: 0,
        callout: 'Front wheels pointed LEFT ↖',
      },
      {
        title: '3. Rest Tire Against Curb',
        action:
          'Ease off the brake gently so the car rolls back a few cm until the rear of the front-right tire kisses the curb.',
        wheelAngleDeg: -34,
        gear: 'N',
        signal: 'none',
        carX: 154,
        carY: 141,
        carAngleDeg: -3,
        callout: 'Tire wedges safely on curb',
      },
      {
        title: '4. Park + Parking Brake ON',
        action:
          'Shift into Park (P) and firmly engage the Parking Brake. (Downhill? Turn wheels RIGHT toward curb instead!)',
        wheelAngleDeg: -34,
        gear: 'P',
        signal: 'none',
        carX: 154,
        carY: 141,
        carAngleDeg: -3,
        callout: 'Gear: P · E-Brake ENGAGED ✓',
      },
    ],
  },
  'parallel-park': {
    id: 'parallel-park',
    title: 'Parallel Parking',
    subtitle: 'Smooth 4-Step Curbside Entry',
    portUnionSpot: 'Tideswell Blvd (often near Bonnydon Cres)',
    autoFailRule:
      'Mounting/striking the curb hard, or staring only at the backup camera instead of looking out the rear window.',
    steps: [
      {
        title: '1. Signal & Align Parallel (~1 m Side Gap)',
        action:
          'Signal RIGHT. Pull up parallel beside the car you want to park behind, leaving ~1 m side clearance and aligning mirrors/rear bumpers.',
        wheelAngleDeg: 0,
        gear: 'D',
        signal: 'right',
        carX: 215,
        carY: 88,
        carAngleDeg: 0,
        callout: 'Parallel · ~1 m side gap',
      },
      {
        title: '2. Reverse 45° (1 Full Turn RIGHT)',
        action:
          'Keep RIGHT signal ON. Shift to R, look out REAR window, steer 1 full turn RIGHT, and reverse smoothly until you see the target car’s rear taillight in your side window.',
        wheelAngleDeg: 34,
        gear: 'R',
        signal: 'right',
        carX: 168,
        carY: 112,
        carAngleDeg: -36,
        callout: 'Watch taillight in side window',
      },
      {
        title: '3. Steer Full Lock LEFT While Reversing',
        action:
          'Once the target car’s rear taillight appears in your side window, steer ALL THE WAY LEFT while reversing to tuck parallel within 30 cm of the curb.',
        wheelAngleDeg: -34,
        gear: 'R',
        signal: 'right',
        carX: 122,
        carY: 138,
        carAngleDeg: -14,
        callout: 'Full LEFT · tuck nose cleanly',
      },
      {
        title: '4. Straighten Wheels & Leave Safe Space',
        action:
          'Straighten your front wheels, leave a safe distance behind the front car and ≤30 cm from the curb, shift to Park (P), set Parking Brake, and cancel signal.',
        wheelAngleDeg: 0,
        gear: 'P',
        signal: 'none',
        carX: 108,
        carY: 144,
        carAngleDeg: 0,
        callout: 'Straight · safe gap · P ✓',
      },
      {
        title: '5. Signal LEFT & Pull Out',
        action:
          'Shift to D, release E-Brake, signal LEFT, check left mirror & blind spot, and glide smoothly past the target car.',
        wheelAngleDeg: -24,
        gear: 'D',
        signal: 'left',
        carX: 146,
        carY: 112,
        carAngleDeg: -16,
        callout: 'Left signal + blind spot',
      },
    ],
  },
  'three-point-turn': {
    id: 'three-point-turn',
    title: 'Three-Point Turn (K-Turn)',
    subtitle: 'Full 360° Observation on Narrow Streets',
    portUnionSpot: 'Durness Ave or upper Tideswell Blvd',
    autoFailRule:
      'Hitting either curb, skipping 360° blind spot checks before gear changes, or blocking oncoming traffic.',
    steps: [
      {
        title: '1. Pull Over & Stop',
        action:
          'Signal right, pull next to right curb, and stop completely. Check ahead and behind for clear road.',
        wheelAngleDeg: 0,
        gear: 'D',
        signal: 'right',
        carX: 90,
        carY: 146,
        carAngleDeg: 0,
        callout: 'Stop at curb · Scan both ways',
      },
      {
        title: '2. Leg 1 — Full Lock LEFT',
        action:
          'Signal LEFT + Left Blind Spot. Steer full lock LEFT across street; stop ~30 cm before far curb.',
        wheelAngleDeg: -36,
        gear: 'D',
        signal: 'left',
        carX: 158,
        carY: 64,
        carAngleDeg: -72,
        callout: 'Stop before opposite curb',
      },
      {
        title: '3. Leg 2 — Reverse Full RIGHT',
        action:
          'Signal RIGHT, shift to R, look out REAR window + scan both ways. Steer full RIGHT backing across centerline.',
        wheelAngleDeg: 36,
        gear: 'R',
        signal: 'right',
        carX: 205,
        carY: 132,
        carAngleDeg: -142,
        callout: 'Look out rear window',
      },
      {
        title: '4. Leg 3 — Drive Away',
        action:
          'Shift to D, scan ahead, straighten wheels into the new right-hand lane, and smoothly accelerate to 40 km/h.',
        wheelAngleDeg: 0,
        gear: 'D',
        signal: 'none',
        carX: 118,
        carY: 66,
        carAngleDeg: 180,
        callout: 'Clean exit in right lane ✓',
      },
    ],
  },
  'reverse-park': {
    id: 'reverse-park',
    title: 'Final Plaza Park (91 Rylander)',
    subtitle: 'Finish Strong — Zero Late Deductions',
    portUnionSpot: 'Port Union DriveTest Parking Bays',
    autoFailRule:
      'Cutting across empty bays, forgetting to signal into the spot, or reversing without looking behind.',
    steps: [
      {
        title: '1. Signal & Line Up',
        action:
          'Creep at ≤15 km/h. Signal toward the bay. For reverse park, pass ~2 bays ahead and stay ~1.5 m out from painted lines.',
        wheelAngleDeg: 0,
        gear: 'D',
        signal: 'right',
        carX: 222,
        carY: 74,
        carAngleDeg: 0,
        callout: 'Signal on · 15 km/h max',
      },
      {
        title: '2. 360° Check & Angle In',
        action:
          'Shift to R. Look out REAR window and both side mirrors. Steer full lock toward the bay watching painted lines.',
        wheelAngleDeg: 34,
        gear: 'R',
        signal: 'right',
        carX: 174,
        carY: 102,
        carAngleDeg: -48,
        callout: 'Watch painted lines in mirrors',
      },
      {
        title: '3. Straighten Into Bay',
        action:
          'As your car aligns parallel with the painted bay lines, straighten the wheel and reverse squarely into the center.',
        wheelAngleDeg: 0,
        gear: 'R',
        signal: 'none',
        carX: 158,
        carY: 142,
        carAngleDeg: -90,
        callout: 'Centered between white lines',
      },
      {
        title: '4. Secure Vehicle',
        action:
          'Stop before the rear curb/line. Shift to Park (P), engage Parking Brake firmly, cancel signal, and await examiner sign-off!',
        wheelAngleDeg: 0,
        gear: 'P',
        signal: 'none',
        carX: 158,
        carY: 148,
        carAngleDeg: -90,
        callout: 'Park + E-Brake · Pass ✓',
      },
    ],
  },
}

export const PORT_UNION_PASS_TIPS = [
  {
    title: 'Exaggerated Head Movements',
    badge: '#1 Deduction',
    detail:
      'Examiners cannot see eye-only glances. Turn your chin clearly toward your rearview mirror every 5–8 seconds, Left-Right-Left at every intersection, and over your shoulder for every blind spot.',
  },
  {
    title: 'Master the 40 ↔ 60 km/h Rhythm',
    badge: 'Speed Control',
    detail:
      'Hold 40 km/h on Rylander, Tideswell, Durness, Durnford, and Vandorf. On Sheppard Ave E and Kingston Rd, accelerate briskly up to 60 km/h—lingering at 48 km/h gets flagged for impeding traffic.',
  },
  {
    title: 'Stick to the Right Driving Lane',
    badge: 'Lane Discipline',
    detail:
      'Always turn right into the rightmost lane and return to the right lane after any left lane change on Sheppard or Kingston. Never change lanes inside an intersection.',
  },
  {
    title: 'Durness Ave Uphill Parking',
    badge: 'Local Trap',
    detail:
      'Durness Ave has a subtle uphill grade. Pull within 30 cm, turn wheels HARD LEFT (away from curb), let front-right tire kiss the curb, shift to Park (P), and engage the Parking Brake.',
  },
  {
    title: 'Rear Window Look While Reversing',
    badge: 'Auto-Fail Risk',
    detail:
      'Treat the backup camera as secondary only. During parallel parking, 3-point turns, and reverse bay parking, physically turn and look out the rear windshield.',
  },
] as const
