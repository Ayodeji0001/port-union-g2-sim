import { Effect, Schema } from 'effect'
import {
  type CoordTuple,
  type G2Route,
  G2RouteSchema,
  RouteValidationError,
} from '../domain/schema'
import { ROUTE_1_COORDS, ROUTE_2_COORDS } from './routeCoords'

export const PORT_UNION_CENTER: CoordTuple = [-79.15242, 43.79715]

const RAW_ROUTES = [
  {
    id: 'durness-hill-loop',
    name: 'Route A · Durness Hill Loop',
    badge: 'Route A',
    tagline: 'Rylander → Tideswell → Durness (Uphill Park) → Durnford → Sheppard → Kingston',
    durationLabel: '~12 min real test',
    difficulty: 'Most Common',
    coordinates: ROUTE_1_COORDS,
    checkpoints: [
      {
        id: 'r1-depart',
        distanceM: 0,
        instruction: 'Exit DriveTest Bay (91 Rylander Blvd)',
        street: 'Port Union DriveTest Plaza',
        laneGuidance: '15 km/h · Stay right in plaza aisle',
        laneScene: 'plaza-exit',
        laneRuleSummary:
          'Creep along right half of the parking aisle at ≤15 km/h; yield to pedestrians.',
        laneMistakeNote: 'Cutting diagonally across empty bays is an immediate deduction.',
        kind: 'depart',
        speedLimitKmh: 15,
        idealSpeedKmh: 15,
        signal: 'none',
        dwellSeconds: 2.5,
        dwellGear: 'D',
        examinerChecks: [
          '360° scan before moving out of bay',
          'Seatbelt fastened, mirrors checked, parking brake fully released',
          'Yield to pedestrians & reversing test vehicles in lot',
        ],
        trapWarning: 'Do not cut across parking aisles or rush out before scanning pedestrians.',
        voiceCue:
          'Starting your Port Union G2 test at 91 Rylander Boulevard. Perform a 360 degree check, release your parking brake, and exit the aisle slowly at 15 kilometers per hour.',
      },
      {
        id: 'r1-rylander-exit',
        distanceM: 70,
        instruction: 'Stop & Turn Left onto Rylander Blvd',
        street: 'Rylander Boulevard (Westbound)',
        laneGuidance: 'Full stop before sidewalk · Signal Left',
        laneScene: 'stop-left-turn',
        laneRuleSummary:
          'Stop completely BEFORE the sidewalk edge, creep slightly to see, then turn cleanly past the yellow centerline into the right westbound lane.',
        laneMistakeNote:
          'Stopping ON the sidewalk or cutting across the yellow line loses major points.',
        kind: 'stop-sign',
        speedLimitKmh: 40,
        idealSpeedKmh: 40,
        signal: 'left',
        dwellSeconds: 3,
        dwellGear: 'D',
        examinerChecks: [
          'Complete 3-second stop BEFORE the sidewalk line',
          'Scan Left → Right → Left for cyclists & plaza traffic',
          'Turn cleanly into the westbound lane at 40 km/h',
        ],
        trapWarning:
          'Rolling over the sidewalk while exiting the plaza is one of the earliest G2 fails.',
        voiceCue:
          'Stop completely before the sidewalk. Scan left, right, left, then turn left onto Rylander Boulevard. Speed limit is 40.',
        quiz: {
          question: 'Exiting 91 Rylander Plaza onto Rylander Blvd, where must you stop first?',
          options: [
            'Before the sidewalk edge, then creep forward only if sightlines are blocked',
            'Roll across the sidewalk so your nose is right at the curb edge',
            'No stop needed if Rylander Blvd looks clear',
          ],
          correctIndex: 0,
          examinerFeedback:
            'Ontario law requires a full stop BEFORE the sidewalk when exiting a driveway or plaza, followed by a Left-Right-Left scan.',
        },
      },
      {
        id: 'r1-tideswell-right',
        distanceM: 244,
        instruction: 'All-Way Stop · Turn Right onto Tideswell Blvd',
        street: 'Tideswell Boulevard (Northbound)',
        laneGuidance: 'Full Stop Behind White Bar · Right Lane · 40 km/h',
        laneScene: 'stop-right-turn',
        laneRuleSummary:
          'Hold 3 full seconds BEHIND the painted white stop bar, check right blind spot for cyclists, and hug the right curb lane around the turn.',
        laneMistakeNote:
          'Swinging wide toward the yellow centerline on a right turn triggers a lane error.',
        kind: 'stop-sign',
        speedLimitKmh: 40,
        idealSpeedKmh: 40,
        signal: 'right',
        dwellSeconds: 3,
        dwellGear: 'D',
        examinerChecks: [
          'Mirror → Right Signal → Right Blind Spot check',
          'Full 3-second stop BEHIND the painted white stop line',
          'Turn tightly into the right curb lane (no wide swing)',
        ],
        trapWarning: 'Watch closely for pedestrians crossing at Rylander & Tideswell.',
        voiceCue:
          'Mirror, signal right, check your right blind spot. Stop completely behind the white line for 3 seconds, then turn tightly right onto Tideswell Boulevard.',
      },
      {
        id: 'r1-parallel-park',
        distanceM: 462,
        instruction: 'Parallel Park Along Tideswell Blvd',
        street: 'Tideswell Blvd near Bonnydon Cres',
        laneGuidance: 'Signal Right · ≤30 cm From Curb · Rear Window Look',
        laneScene: 'parallel-park',
        laneRuleSummary:
          'Pull parallel (~0.8 m side gap), reverse at 45° while looking out the REAR window, counter-steer left, and finish parallel within 30 cm of the curb.',
        laneMistakeNote:
          'Staring only at the backup camera or climbing the curb is an instant fail.',
        kind: 'parallel-park',
        speedLimitKmh: 40,
        idealSpeedKmh: 40,
        signal: 'right',
        dwellSeconds: 12,
        dwellGear: 'R',
        examinerChecks: [
          'Signal right & align mirrors alongside target vehicle (~0.8 m gap)',
          'Turn torso to look out REAR window while reversing (never camera-only)',
          'Finish parallel within 30 cm of curb, shift to P + E-Brake',
          'Signal left + Left Blind Spot check before re-entering lane',
        ],
        trapWarning:
          'Small adjustments are allowed if you signal & check blind spots—never rush into the curb.',
        voiceCue:
          'Examiner requests a parallel park on Tideswell Boulevard. Signal right, check 360 degrees, look out your rear window while reversing, and stop within 30 centimeters of the curb.',
        maneuverGuideId: 'parallel-park',
        quiz: {
          question:
            'During your parallel park on Tideswell Blvd, what does the examiner watch most closely while reversing?',
          options: [
            'Keeping eyes fixed on the dashboard backup camera',
            'Turning your torso to look out the rear window + 360° blind spot checks',
            'Finishing in one single motion even if you bump the curb',
          ],
          correctIndex: 1,
          examinerFeedback:
            'Examiners fail camera-only reversing. Always look over your shoulder out the rear window—and remember polite corrections are allowed if you signal and check!',
        },
      },
      {
        id: 'r1-durness-right',
        distanceM: 525,
        instruction: 'Turn Right onto Durness Ave',
        street: 'Durness Avenue (Eastbound)',
        laneGuidance: '40 km/h Residential · Uphill Grade Ahead',
        laneScene: 'residential-40',
        laneRuleSummary:
          'Hold 38–40 km/h on the right half of the street, keeping 1 m clearance from parked cars while staying right of the imaginary centerline.',
        laneMistakeNote:
          'Drifting down the middle of an unmarked residential road loses lane-position marks.',
        kind: 'turn-right',
        speedLimitKmh: 40,
        idealSpeedKmh: 38,
        signal: 'right',
        examinerChecks: [
          'Mirror → Right Signal → Right Blind Spot',
          'Stay right of road center while passing parked vehicles',
          'Notice the subtle uphill slope on Durness Ave',
        ],
        voiceCue:
          'Signal right, check your blind spot, and turn right onto Durness Avenue. Keep to the right side of the street at 40.',
      },
      {
        id: 'r1-uphill-park',
        distanceM: 707,
        instruction: 'Uphill Parking (The Port Union Special)',
        street: 'Durness Avenue (Upward Slope + Curb)',
        laneGuidance: 'Wheels HARD LEFT (Away from Curb) + E-Brake',
        laneScene: 'uphill-park',
        laneRuleSummary:
          'Pull within 30 cm of the curb, steer HARD LEFT (away from curb), let back of front-right tire kiss the curb, shift to Park (P), and engage Parking Brake.',
        laneMistakeNote:
          'Turning wheels RIGHT (toward curb) or forgetting the E-Brake fails this check.',
        kind: 'uphill-park',
        speedLimitKmh: 40,
        idealSpeedKmh: 38,
        signal: 'right',
        dwellSeconds: 5.5,
        dwellGear: 'P',
        examinerChecks: [
          'Signal right, stop smoothly within 30 cm of the curb',
          'Turn steering wheel HARD LEFT (away from curb — "Up, Up, and Away!")',
          'Let car settle lightly so back of front-right tire rests on curb',
          'Shift to Park (P) and firmly engage Parking Brake',
        ],
        trapWarning:
          'Durness Ave has a subtle uphill incline—Port Union examiners test this maneuver constantly.',
        voiceCue:
          'Examiner requests uphill parking with a curb. Turn your front wheels hard LEFT away from the curb, shift to Park, and pull the parking brake.',
        maneuverGuideId: 'uphill-park',
        quiz: {
          question:
            'You are asked to park UPHILL WITH A CURB on Durness Ave. Which way must your front wheels point?',
          options: [
            'Straight ahead with Parking Brake on',
            'Hard RIGHT (toward the curb)',
            'Hard LEFT (away from the curb) + Parking Brake ON',
          ],
          correctIndex: 2,
          examinerFeedback:
            'Correct: "Up, Up, and Away!" Point wheels HARD LEFT so if the car rolls backward, the rear of the front-right tire wedges safely into the curb. Always pull the E-Brake.',
        },
      },
      {
        id: 'r1-durnford-left',
        distanceM: 931,
        instruction: 'Stop Sign · Turn Right onto Durnford Rd South',
        street: 'Durnford Road (Southbound · Quiet Side Street)',
        laneGuidance: '3-Sec Stop Behind White Line · Right Turn for 3-Point Turn',
        laneScene: 'stop-right-turn',
        laneRuleSummary:
          'Stop fully behind the painted stop line for 3 seconds, scan Left-Right-Left, and turn right onto quiet Durnford Rd South for your three-point turn.',
        laneMistakeNote:
          'Rolling through the T-intersection stop sign is an instant automatic fail.',
        kind: 'stop-sign',
        speedLimitKmh: 40,
        idealSpeedKmh: 36,
        signal: 'right',
        dwellSeconds: 3,
        dwellGear: 'D',
        examinerChecks: [
          'Full 3-second stop behind white stop bar',
          'Exaggerated Left → Right → Left head scan',
          'Turn cleanly into Durnford Rd South preparing for 3-point turn',
        ],
        voiceCue:
          'Full 3-second stop behind the stop line at Durnford Road. Scan left, right, left, and turn right onto Durnford South for a three-point turn.',
      },
      {
        id: 'r1-three-point',
        distanceM: 998,
        instruction: 'Three-Point Turn · Reverse Direction Northbound',
        street: 'Durnford Road (Quiet Residential)',
        laneGuidance: 'Stop at Right Curb → 180° K-Turn → Drive North',
        laneScene: 'three-point-turn',
        laneRuleSummary:
          'Signal right and stop at right curb. Signal left + 360° scan, Point 1 full lock left, Point 2 reverse full lock right looking out rear window, Point 3 drive north toward Sheppard.',
        laneMistakeNote:
          'Touching either curb or skipping a 360° scan before shifting gears triggers deductions.',
        kind: 'three-point-turn',
        speedLimitKmh: 40,
        idealSpeedKmh: 38,
        signal: 'right',
        dwellSeconds: 11,
        dwellGear: 'D',
        examinerChecks: [
          'Signal right, pull to right curb and stop completely first',
          'Signal left + check 360° before Point 1 across road',
          'Signal right, shift to R, look out REAR window for Point 2',
          'Signal left, shift to D, drive cleanly NORTH toward Sheppard',
        ],
        trapWarning:
          'Never touch either curb, and signal + scan 360° before every leg of the 3-point turn.',
        voiceCue:
          'Perform a three-point turn on Durnford Road to head back north toward Sheppard Avenue. Signal right, stop at the curb, scan 360 degrees, and execute all three legs cleanly.',
        maneuverGuideId: 'three-point-turn',
      },
      {
        id: 'r1-sheppard-right',
        distanceM: 1110,
        instruction: 'Turn Right onto Sheppard Ave E → Accelerate to 60',
        street: 'Sheppard Avenue East (Eastbound · 60 km/h)',
        laneGuidance: 'Enter Rightmost Lane · Smoothly Build to 60 km/h',
        laneScene: 'stop-right-turn',
        laneRuleSummary:
          'Stop behind white bar, wait for a safe gap in 60 km/h traffic, turn directly into the RIGHTMOST curb lane, then accelerate briskly up to 60 km/h.',
        laneMistakeNote:
          'Drifting into the left lane on your right turn or crawling at 45 km/h loses points.',
        kind: 'stop-sign',
        speedLimitKmh: 60,
        idealSpeedKmh: 60,
        signal: 'right',
        dwellSeconds: 3,
        dwellGear: 'D',
        examinerChecks: [
          'Full stop behind stop line; check left for fast 60 km/h traffic',
          'Right blind spot check for cyclists before turning',
          'Enter RIGHTMOST lane cleanly, then accelerate smoothly to 60 km/h',
        ],
        trapWarning:
          'Do NOT turn wide into the left lane—always enter the curb lane first, then change lanes only when asked.',
        voiceCue:
          'Turn right onto Sheppard Avenue East into the rightmost curb lane, then smoothly accelerate up to 60 kilometers per hour.',
      },
      {
        id: 'r1-sheppard-lane',
        distanceM: 1312,
        instruction: 'Accelerate to 60 → Lane Change Left & Return Right',
        street: 'Sheppard Avenue East (Multi-Lane Arterial)',
        laneGuidance: 'M-S-B · Keep 60 km/h Across Dashed Line · Return Right',
        laneScene: 'arterial-lane-change',
        laneRuleSummary:
          'Match 60 km/h first. Execute Mirror → Signal → Blind Spot, glide smoothly across the dashed white line without braking, then Mirror → Right Signal → Right Blind Spot back to the right driving lane.',
        laneMistakeNote:
          'Braking during a lane change, skipping shoulder checks, or camping in the left lane.',
        kind: 'lane-change',
        speedLimitKmh: 60,
        idealSpeedKmh: 60,
        signal: 'left',
        examinerChecks: [
          'Reach & maintain 60 km/h BEFORE crossing the dashed white lane line',
          'Mirror → Left Signal → Exaggerated Left Shoulder Check',
          'Smooth shallow angle into left lane (never brake while changing)',
          'Return to the RIGHT driving lane via Mirror → Right Signal → Right Blind Spot',
        ],
        trapWarning:
          'Ontario examiners expect you to drive in the right-hand lane unless passing or preparing to turn left.',
        voiceCue:
          'At 60 kilometers per hour on Sheppard Avenue, check mirror, signal left, check your blind spot, glide smoothly into the left lane, and return to the right driving lane when safe.',
        quiz: {
          question:
            'On Sheppard Ave E (60 km/h), after completing a left lane change cleanly, what should you do once traffic allows?',
          options: [
            'Stay in the left lane until your next turn',
            'Slow down to 50 km/h to be extra cautious',
            'Mirror → Right Signal → Right Blind Spot and return to the right driving lane at 60 km/h',
          ],
          correctIndex: 2,
          examinerFeedback:
            'Always return to the right driving lane when safe—and maintain 60 km/h smoothly while crossing the dashed lane line.',
        },
      },
      {
        id: 'r1-kingston-right',
        distanceM: 1516,
        instruction: 'Turn Right onto Kingston Rd',
        street: 'Kingston Road (Southwestbound · 60 km/h)',
        laneGuidance: 'Right Curb Lane · Watch Crosswalk & Fast Flow',
        laneScene: 'stop-right-turn',
        laneRuleSummary:
          'Check signal light & crosswalk pedestrians at Sheppard / Kingston, check right blind spot, turn tightly into the right lane, and match 60 km/h flow.',
        laneMistakeNote:
          'Forcing fast Kingston Rd traffic to brake by pulling into a tight gap is an auto-fail.',
        kind: 'turn-right',
        speedLimitKmh: 60,
        idealSpeedKmh: 60,
        signal: 'right',
        dwellSeconds: 3,
        dwellGear: 'D',
        examinerChecks: [
          'Check traffic light & pedestrians at Sheppard / Port Union / Kingston',
          'Right blind spot check for cyclists before turning',
          'Enter right curb lane and build smoothly to 60 km/h',
        ],
        trapWarning: 'Heavy arterial intersection—wait for a genuinely safe gap.',
        voiceCue:
          'Turn right onto Kingston Road into the right curb lane and build smoothly up to 60 kilometers per hour.',
      },
      {
        id: 'r1-kingston-cruise',
        distanceM: 1675,
        instruction: 'Stick to Right Lane · Watch TTC Buses',
        street: 'Kingston Road (60 km/h Arterial)',
        laneGuidance: 'Hold 58–60 km/h · Right Lane · Mirror Every 5s',
        laneScene: 'arterial-right-lane',
        laneRuleSummary:
          'Stay centered in the right driving lane at 58–60 km/h. Leave 3+ seconds space behind TTC buses and visibly check your rearview mirror every 5–8 seconds.',
        laneMistakeNote: 'Tailgating a stopping TTC bus or letting speed creep down to 48 km/h.',
        kind: 'straight',
        speedLimitKmh: 60,
        idealSpeedKmh: 60,
        signal: 'none',
        examinerChecks: [
          'Stay centered in the right driving lane at 58–60 km/h',
          'Leave 3+ second buffer behind TTC buses & right-turning cars',
          'Visibly turn head to check rearview mirror every 5–8 seconds',
        ],
        trapWarning: 'Creeping over 63 km/h OR lagging at 48 km/h on Kingston Rd both lose points.',
        voiceCue:
          'Stick to the right lane at 60 kilometers per hour on Kingston Road. Check your rearview mirror every five seconds and watch for TTC bus stops.',
      },
      {
        id: 'r1-rylander-return',
        distanceM: 1833,
        instruction: 'Turn Right onto Rylander Blvd',
        street: 'Rylander Boulevard (Drop to 40 km/h)',
        laneGuidance: 'Signal Right Early · Drop Speed to 40 km/h',
        laneScene: 'stop-right-turn',
        laneRuleSummary:
          'Signal right early from the right curb lane, check your right blind spot, slow cleanly before the curve, and immediately settle at 40 km/h on Rylander Blvd.',
        laneMistakeNote: 'Carrying 55 km/h highway-feel speed back onto 40 km/h Rylander Blvd.',
        kind: 'turn-right',
        speedLimitKmh: 40,
        idealSpeedKmh: 40,
        signal: 'right',
        examinerChecks: [
          'Mirror → Right Signal early → Right Blind Spot check',
          'Slow smoothly before entering corner; hug right lane',
          'Drop promptly to 40 km/h on Rylander Blvd',
        ],
        voiceCue:
          'Signal right early, check your right blind spot, and turn right onto Rylander Boulevard. Drop your speed to 40.',
      },
      {
        id: 'r1-plaza-enter',
        distanceM: 2166,
        instruction: 'Yield & Turn Left into 91 Rylander Plaza',
        street: 'Village of Abbey Lane Plaza Entrance',
        laneGuidance: 'Keep Wheels STRAIGHT While Waiting · 15 km/h Lot',
        laneScene: 'left-turn-yield',
        laneRuleSummary:
          'Signal left early, position close to the yellow centerline with front wheels STRAIGHT while yielding to oncoming Rylander traffic, then turn smoothly into the plaza at 15 km/h.',
        laneMistakeNote:
          'Pre-turning wheels left while waiting (if rear-ended, you get pushed into oncoming cars).',
        kind: 'turn-left',
        speedLimitKmh: 15,
        idealSpeedKmh: 15,
        signal: 'left',
        dwellSeconds: 2.5,
        dwellGear: 'D',
        examinerChecks: [
          'Signal left early and keep front wheels STRAIGHT while yielding',
          'Yield to oncoming Rylander cars & sidewalk pedestrians',
          'Drop to 15 km/h as soon as you enter the DriveTest plaza',
        ],
        voiceCue:
          'Signal left, keep your wheels straight while waiting for oncoming traffic, then turn left into the 91 Rylander DriveTest plaza.',
      },
      {
        id: 'r1-final-park',
        distanceM: 2270,
        instruction: 'Final Front-In or Reverse Park · Pass!',
        street: 'Port Union DriveTest Parking Bay',
        laneGuidance: 'Signal Into Bay · Center Between Lines · P + E-Brake',
        laneScene: 'plaza-park',
        laneRuleSummary:
          'Signal into the examiner-chosen bay, center squarely between both painted white lines, stop before the curb, shift to Park (P), and engage the Parking Brake.',
        laneMistakeNote:
          'Relaxing early—forgetting to signal into the final spot or crossing painted lines.',
        kind: 'arrive-park',
        speedLimitKmh: 15,
        idealSpeedKmh: 0,
        signal: 'right',
        dwellSeconds: 4,
        dwellGear: 'P',
        examinerChecks: [
          'Signal toward the designated bay and scan for pedestrians',
          'Center vehicle evenly between both painted white parking lines',
          'Shift to Park (P), engage Parking Brake, cancel turn signal',
        ],
        trapWarning:
          'The test is not over until the car is in Park with the E-Brake on—stay sharp in the lot!',
        voiceCue:
          'Signal into your parking bay, center squarely between the painted white lines, shift to Park, and engage your parking brake. Ideal Port Union G2 pass complete!',
        maneuverGuideId: 'reverse-park',
      },
    ],
  },
  {
    id: 'vandorf-sheppard-loop',
    name: 'Route B · Vandorf & Sheppard Loop',
    badge: 'Route B',
    tagline: 'Rylander → Full Tideswell → Vandorf St → Extended Sheppard (60) → Kingston',
    durationLabel: '~14 min real test',
    difficulty: 'Common Alternate',
    coordinates: ROUTE_2_COORDS,
    checkpoints: [
      {
        id: 'r2-depart',
        distanceM: 0,
        instruction: 'Exit DriveTest Bay (91 Rylander Blvd)',
        street: 'Port Union DriveTest Plaza',
        laneGuidance: '15 km/h · Right Half of Aisle · 360° Scan',
        laneScene: 'plaza-exit',
        laneRuleSummary:
          'Perform a 360° scan, release E-Brake, and creep along the right half of the aisle at 15 km/h.',
        laneMistakeNote: 'Cutting across empty bays or ignoring plaza pedestrians.',
        kind: 'depart',
        speedLimitKmh: 15,
        idealSpeedKmh: 15,
        signal: 'none',
        dwellSeconds: 2.5,
        dwellGear: 'D',
        examinerChecks: [
          'Full 360° observation before rolling out',
          'Maintain ≤15 km/h inside the Abbey Lane plaza',
          'Yield to pedestrians & reversing vehicles',
        ],
        voiceCue:
          'Starting Route B at 91 Rylander Boulevard. Check 360 degrees and exit the parking lot smoothly at 15 kilometers per hour.',
      },
      {
        id: 'r2-rylander-exit',
        distanceM: 70,
        instruction: 'Stop & Turn Left onto Rylander Blvd',
        street: 'Rylander Boulevard (Westbound)',
        laneGuidance: 'Stop Before Sidewalk · Signal Left · 40 km/h',
        laneScene: 'stop-left-turn',
        laneRuleSummary:
          'Full stop BEFORE the sidewalk edge, scan Left-Right-Left, then turn cleanly into the westbound lane.',
        laneMistakeNote: 'Rolling over the sidewalk before stopping.',
        kind: 'stop-sign',
        speedLimitKmh: 40,
        idealSpeedKmh: 40,
        signal: 'left',
        dwellSeconds: 3,
        dwellGear: 'D',
        examinerChecks: [
          'Complete 3-second stop behind sidewalk edge',
          'Left → Right → Left head scan',
          'Enter westbound lane cleanly at 40 km/h',
        ],
        voiceCue:
          'Stop completely before the sidewalk, scan both ways, and turn left onto Rylander Boulevard.',
      },
      {
        id: 'r2-tideswell-right',
        distanceM: 244,
        instruction: 'All-Way Stop · Turn Right onto Tideswell Blvd',
        street: 'Tideswell Boulevard (Northbound · 40 km/h)',
        laneGuidance: '3-Sec Stop Behind White Line · Right Curb Lane',
        laneScene: 'stop-right-turn',
        laneRuleSummary:
          'Hold 3 seconds behind the painted white stop bar, check right blind spot, and stay tight in the right lane.',
        laneMistakeNote: 'Swinging wide across the yellow centerline on a right turn.',
        kind: 'stop-sign',
        speedLimitKmh: 40,
        idealSpeedKmh: 40,
        signal: 'right',
        dwellSeconds: 3,
        dwellGear: 'D',
        examinerChecks: [
          'Mirror → Right Signal → Right Blind Spot',
          'Full 3-second stop behind painted white stop bar',
          'Hold steady 40 km/h through residential & school zone',
        ],
        voiceCue:
          'Mirror, signal right, check your blind spot, stop behind the white line, and turn right onto Tideswell Boulevard.',
      },
      {
        id: 'r2-parallel-park',
        distanceM: 462,
        instruction: 'Parallel Park on Tideswell Blvd',
        street: 'Tideswell Blvd near Bonnydon Cres',
        laneGuidance: 'Signal Right · Rear Window Look · ≤30 cm Curb',
        laneScene: 'parallel-park',
        laneRuleSummary:
          'Align 0.8 m beside target car, reverse at 45° looking out REAR window, tuck nose cleanly parallel within 30 cm of curb.',
        laneMistakeNote: 'Backup-camera-only reversing or striking the curb.',
        kind: 'parallel-park',
        speedLimitKmh: 40,
        idealSpeedKmh: 40,
        signal: 'right',
        dwellSeconds: 12,
        dwellGear: 'R',
        examinerChecks: [
          'Signal right & align side-by-side ~0.8 m from target car',
          'Look out REAR window while reversing (supplement with mirrors)',
          'Finish within 30 cm of curb, shift to P + E-Brake',
          'Signal left + blind spot check when pulling out',
        ],
        voiceCue:
          'Perform a parallel park on Tideswell Boulevard. Look out your rear window and keep within 30 centimeters of the curb.',
        maneuverGuideId: 'parallel-park',
      },
      {
        id: 'r2-three-point',
        distanceM: 783,
        instruction: 'Three-Point Turn on Bonnydon Cres · Exit East',
        street: 'Bonnydon Crescent (Quiet Residential · 40 km/h)',
        laneGuidance: 'Stop at Curb → 180° K-Turn → Drive Out East',
        laneScene: 'three-point-turn',
        laneRuleSummary:
          'Pull to right curb on Bonnydon Cres and stop. Signal left + 360° scan, Point 1 full lock left, Point 2 reverse full right looking out rear window, Point 3 drive east back toward Tideswell.',
        laneMistakeNote: 'Forgetting to stop at the right curb first or touching either curb.',
        kind: 'three-point-turn',
        speedLimitKmh: 40,
        idealSpeedKmh: 36,
        signal: 'right',
        dwellSeconds: 11,
        dwellGear: 'D',
        examinerChecks: [
          'Signal right and stop at right curb on Bonnydon Cres first',
          'Signal left + 360° check before Point 1 across street',
          'Signal right, shift to R, look out REAR window for Point 2',
          'Signal left, shift to D, drive straight EAST back to Tideswell',
        ],
        voiceCue:
          'Execute a three-point turn on Bonnydon Crescent to head back out toward Tideswell Boulevard. Stop at the curb, scan 360 degrees, and complete all three legs cleanly.',
        maneuverGuideId: 'three-point-turn',
      },
      {
        id: 'r2-vandorf-right',
        distanceM: 902,
        instruction: 'Turn Right onto Vandorf St',
        street: 'Vandorf Street (Northeastbound · 40 km/h)',
        laneGuidance: 'Right Curb Lane · Scan Driveways',
        laneScene: 'residential-40',
        laneRuleSummary:
          'Hug right half of Vandorf St at 38–40 km/h, leaving 1 m clearance around parked cars.',
        laneMistakeNote: 'Drifting down the middle of the street.',
        kind: 'turn-right',
        speedLimitKmh: 40,
        idealSpeedKmh: 38,
        signal: 'right',
        examinerChecks: [
          'Mirror → Right Signal → Right Blind Spot',
          'Keep right on Vandorf St; scan driveways',
        ],
        voiceCue: 'Signal right, check your blind spot, and turn right onto Vandorf Street.',
      },
      {
        id: 'r2-vandorf-hill',
        distanceM: 987,
        instruction: 'Roadside Hill Parking Check',
        street: 'Vandorf Street',
        laneGuidance: 'Set Wheels for Slope + Engage Parking Brake',
        laneScene: 'uphill-park',
        laneRuleSummary:
          'Pull within 30 cm of curb. Uphill w/ curb: Wheels HARD LEFT. Downhill: Wheels HARD RIGHT. Always Park (P) + E-Brake.',
        laneMistakeNote: 'Leaving wheels straight or skipping the parking brake.',
        kind: 'uphill-park',
        speedLimitKmh: 40,
        idealSpeedKmh: 38,
        signal: 'right',
        dwellSeconds: 5,
        dwellGear: 'P',
        examinerChecks: [
          'Pull smoothly within 30 cm of right curb',
          'Uphill w/ curb: Wheels LEFT · Downhill: Wheels RIGHT',
          'Shift to Park (P) and engage Parking Brake firmly',
        ],
        voiceCue:
          'Perform a hill park on Vandorf Street. Point your wheels correctly for the curb grade, shift to Park, and pull the parking brake.',
        maneuverGuideId: 'uphill-park',
        quiz: {
          question:
            'If asked to park DOWNHILL on Vandorf St (with or without curb), how should your front wheels be turned?',
          options: [
            'Hard RIGHT (toward the curb / road edge) + Parking Brake ON',
            'Hard LEFT (into traffic)',
            'Straight ahead',
          ],
          correctIndex: 0,
          examinerFeedback:
            'Downhill is ALWAYS wheels RIGHT (toward the curb/shoulder) so a runaway car rolls off the roadway, never into traffic.',
        },
      },
      {
        id: 'r2-sheppard-right',
        distanceM: 1058,
        instruction: 'Stop & Turn Right onto Sheppard Ave E → 60 km/h',
        street: 'Sheppard Avenue East (Southeastbound · 60 km/h)',
        laneGuidance: 'Stop Behind Line · Enter Right Lane · Build to 60',
        laneScene: 'stop-right-turn',
        laneRuleSummary:
          'Full stop at Vandorf & Sheppard. Wait for clear gap, turn cleanly into rightmost lane, then accelerate briskly to 60 km/h.',
        laneMistakeNote: 'Turning wide into the left lane or failing to reach 60 km/h.',
        kind: 'stop-sign',
        speedLimitKmh: 60,
        idealSpeedKmh: 60,
        signal: 'right',
        dwellSeconds: 3,
        dwellGear: 'D',
        examinerChecks: [
          'Complete stop at painted white stop bar',
          'Scan left for 60 km/h oncoming cars + right blind spot for cyclists',
          'Enter RIGHTMOST lane and accelerate smoothly up to 60 km/h',
        ],
        voiceCue:
          'Stop completely at Sheppard Avenue East. Wait for a safe gap, turn right into the right lane, and accelerate to 60.',
      },
      {
        id: 'r2-sheppard-lane',
        distanceM: 1400,
        instruction: 'Extended Sheppard Lane Changes (Left → Right)',
        street: 'Sheppard Avenue East (890 m · 60 km/h)',
        laneGuidance: 'Hold 60 km/h · M-S-B Left · Return to Right Lane',
        laneScene: 'arterial-lane-change',
        laneRuleSummary:
          'Maintain 60 km/h mid-block (never inside intersections like Durnford Rd). Mirror → Signal → Blind Spot left, then return cleanly to the right driving lane.',
        laneMistakeNote:
          'Changing lanes across an intersection or slowing down while crossing dashed lines.',
        kind: 'lane-change',
        speedLimitKmh: 60,
        idealSpeedKmh: 60,
        signal: 'left',
        examinerChecks: [
          'Complete lane changes mid-block—never inside Durnford Rd intersection',
          'Mirror → Signal → Exaggerated Shoulder Check every change',
          'Keep steady 60 km/h while gliding across dashed white divider',
          'Return to RIGHT driving lane once clear',
        ],
        trapWarning:
          'Long 890m Sheppard stretch almost guarantees both a Left and Right lane change test.',
        voiceCue:
          'This extended stretch of Sheppard Avenue East is prime lane-change territory. Maintain 60, mirror, signal, blind spot left, then return smoothly to the right lane.',
        quiz: {
          question:
            'You are about to cross Durnford Rd on Sheppard Ave E when asked to change lanes. What is the ideal move?',
          options: [
            'Change lanes right in the middle of the Durnford Rd intersection',
            'Clear the intersection first, keep 60 km/h, then Mirror → Signal → Blind Spot mid-block',
            'Brake to 40 km/h before moving over',
          ],
          correctIndex: 1,
          examinerFeedback:
            'Never change lanes inside an intersection and never brake unnecessarily while switching lanes. Clear the intersection, hold 60 km/h, and execute M-S-B mid-block.',
        },
      },
      {
        id: 'r2-kingston-right',
        distanceM: 1947,
        instruction: 'Turn Right onto Kingston Rd',
        street: 'Kingston Road (Southwestbound · 60 km/h)',
        laneGuidance: 'Right Curb Lane · Watch Pedestrians & Flow',
        laneScene: 'stop-right-turn',
        laneRuleSummary:
          'Observe traffic lights & crosswalk, right blind spot check, turn cleanly into rightmost Kingston Rd lane, and match 60 km/h.',
        laneMistakeNote: 'Cutting across lanes or missing right-side cyclists.',
        kind: 'turn-right',
        speedLimitKmh: 60,
        idealSpeedKmh: 60,
        signal: 'right',
        dwellSeconds: 3,
        dwellGear: 'D',
        examinerChecks: [
          'Check signal light & crosswalk pedestrians',
          'Right blind spot check before turning into curb lane',
          'Accelerate smoothly to 60 km/h',
        ],
        voiceCue:
          'Turn right onto Kingston Road into the right lane and match the 60 kilometer per hour flow.',
      },
      {
        id: 'r2-kingston-cruise',
        distanceM: 2105,
        instruction: 'Stick to Right Lane · TTC Bus Awareness',
        street: 'Kingston Road (60 km/h)',
        laneGuidance: '58–60 km/h · Right Lane · Mirror Every 5s',
        laneScene: 'arterial-right-lane',
        laneRuleSummary:
          'Hold 58–60 km/h in the right driving lane, watching TTC bus bays and scanning rearview mirror every 5 seconds.',
        laneMistakeNote: 'Tailgating buses or lagging below 52 km/h.',
        kind: 'straight',
        speedLimitKmh: 60,
        idealSpeedKmh: 60,
        signal: 'none',
        examinerChecks: [
          'Centered in right lane at steady 58–60 km/h',
          '3+ second following distance behind TTC buses',
          'Visible rearview mirror checks every 5–8 seconds',
        ],
        voiceCue:
          'Hold 60 in the right lane on Kingston Road and check your rearview mirror frequently.',
      },
      {
        id: 'r2-rylander-return',
        distanceM: 2264,
        instruction: 'Turn Right onto Rylander Blvd',
        street: 'Rylander Boulevard (Drop to 40 km/h)',
        laneGuidance: 'Signal Right Early · Drop to 40 km/h',
        laneScene: 'stop-right-turn',
        laneRuleSummary:
          'Signal early, blind spot check right, slow smoothly before corner, and drop to 40 km/h on Rylander.',
        laneMistakeNote: 'Entering Rylander too fast above 45 km/h.',
        kind: 'turn-right',
        speedLimitKmh: 40,
        idealSpeedKmh: 40,
        signal: 'right',
        examinerChecks: [
          'Mirror → Right Signal → Right Blind Spot',
          'Drop cleanly to 40 km/h right after turning',
        ],
        voiceCue:
          'Signal right, check your blind spot, and turn right onto Rylander Boulevard. Reduce speed to 40.',
      },
      {
        id: 'r2-plaza-enter',
        distanceM: 2596,
        instruction: 'Yield & Turn Left into 91 Rylander Plaza',
        street: 'Village of Abbey Lane Plaza',
        laneGuidance: 'Keep Wheels STRAIGHT While Yielding · 15 km/h',
        laneScene: 'left-turn-yield',
        laneRuleSummary:
          'Keep front wheels straight while waiting for oncoming Rylander cars, then enter plaza at 15 km/h.',
        laneMistakeNote: 'Pre-turning wheels left into oncoming traffic while stopped.',
        kind: 'turn-left',
        speedLimitKmh: 15,
        idealSpeedKmh: 15,
        signal: 'left',
        dwellSeconds: 2.5,
        dwellGear: 'D',
        examinerChecks: [
          'Wheels straight while waiting to turn left',
          'Yield to oncoming vehicles & crosswalk pedestrians',
          'Slow to 15 km/h inside DriveTest lot',
        ],
        voiceCue:
          'Signal left, keep your wheels straight while waiting, and turn back into the DriveTest plaza.',
      },
      {
        id: 'r2-final-park',
        distanceM: 2701,
        instruction: 'Final Front-In or Reverse Park · Pass!',
        street: 'Port Union DriveTest Bay',
        laneGuidance: 'Signal Into Bay · Centered · P + E-Brake',
        laneScene: 'plaza-park',
        laneRuleSummary:
          'Signal into bay, center squarely between painted lines, shift to Park (P), and engage Parking Brake.',
        laneMistakeNote: 'Skipping signal or touching painted lines in the final seconds.',
        kind: 'arrive-park',
        speedLimitKmh: 15,
        idealSpeedKmh: 0,
        signal: 'right',
        dwellSeconds: 4,
        dwellGear: 'P',
        examinerChecks: [
          'Signal into examiner-selected bay',
          'Center vehicle cleanly between painted lines',
          'Shift to Park (P) and engage Parking Brake',
        ],
        voiceCue:
          'Park squarely between the painted lines, shift to Park, and engage your parking brake. Route B complete—ideal G2 pass!',
        maneuverGuideId: 'reverse-park',
      },
    ],
  },
] as const

export function decodeRoutesEffect(): Effect.Effect<readonly G2Route[], RouteValidationError> {
  return Schema.decodeUnknown(Schema.Array(G2RouteSchema))(RAW_ROUTES).pipe(
    Effect.mapError(
      (cause) =>
        new RouteValidationError({
          message: 'Port Union G2 routes failed Effect Schema validation',
          cause,
        }),
    ),
  )
}

export const G2_ROUTES: readonly G2Route[] = Effect.runSync(decodeRoutesEffect())
