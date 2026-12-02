import { MANEUVER_GUIDES } from '$lib/data/maneuvers'
import type { CockpitLayout, G2Route, ManeuverGuideId, MapTheme } from '$lib/domain/schema'
import { formatDistance } from '$lib/engine/geo'
import type { DriveCameraStyle, PlayerVehicleId } from '$lib/three/worldEngine'

export type CockpitCommandIcon =
  | 'checkpoint'
  | 'maneuver'
  | 'route'
  | 'play'
  | 'restart'
  | 'speed'
  | 'layout'
  | 'theme'
  | 'vehicle'
  | 'camera'
  | 'quiz'
  | 'voice'
  | 'road'
  | 'drawer'

export type CockpitCommandAction =
  | { readonly type: 'jump-checkpoint'; readonly checkpointId: string }
  | { readonly type: 'open-maneuver'; readonly maneuverId: ManeuverGuideId }
  | { readonly type: 'select-route'; readonly routeId: string }
  | { readonly type: 'toggle-play' }
  | { readonly type: 'restart' }
  | { readonly type: 'cycle-speed' }
  | { readonly type: 'set-layout'; readonly layout: CockpitLayout }
  | { readonly type: 'set-theme'; readonly theme: MapTheme }
  | { readonly type: 'cycle-vehicle' }
  | { readonly type: 'toggle-camera-style' }
  | { readonly type: 'toggle-quiz' }
  | { readonly type: 'toggle-voice' }
  | { readonly type: 'toggle-road-view' }
  | { readonly type: 'toggle-drawer' }

export interface CockpitCommandItem {
  readonly id: string
  readonly label: string
  readonly subtitle?: string
  readonly badge?: string
  readonly keywords: readonly string[]
  readonly shortcut?: string
  readonly icon: CockpitCommandIcon
  readonly active?: boolean
  readonly action: CockpitCommandAction
}

export interface CockpitCommandGroup {
  readonly id: string
  readonly label: string
  readonly items: readonly CockpitCommandItem[]
}

export interface CockpitCommandContext {
  readonly routes: readonly G2Route[]
  readonly activeRoute: G2Route
  readonly activeCheckpointId: string
  readonly isPlaying: boolean
  readonly speedMultiplier: number
  readonly layoutMode: CockpitLayout
  readonly mapTheme: MapTheme
  readonly playerVehicle: PlayerVehicleId
  readonly fsdCameraStyle: DriveCameraStyle
  readonly quizMode: boolean
  readonly voiceEnabled: boolean
}

const MANEUVER_ORDER: readonly ManeuverGuideId[] = [
  'uphill-park',
  'parallel-park',
  'three-point-turn',
  'reverse-park',
]

function vehicleLabel(vehicle: PlayerVehicleId): string {
  switch (vehicle) {
    case 'tesla':
      return 'Tesla Model S'
    case 'coupe':
      return 'Pearl Coupe'
    case 'hatchback':
      return 'Midnight Sedan'
  }
}

export function buildCockpitCommandGroups(
  ctx: CockpitCommandContext,
): readonly CockpitCommandGroup[] {
  const checkpointItems: CockpitCommandItem[] = ctx.activeRoute.checkpoints.map((cp, idx) => {
    const keywords = [
      cp.street,
      cp.kind.replace(/-/g, ' '),
      cp.laneGuidance,
      cp.laneRuleSummary,
      ...(cp.trapWarning ? [cp.trapWarning] : []),
      `step ${idx + 1}`,
      `${cp.speedLimitKmh} km/h`,
    ]
    return {
      id: `cp:${cp.id}`,
      label: cp.instruction,
      subtitle: `${cp.street} · ${cp.speedLimitKmh} km/h`,
      badge: formatDistance(cp.distanceM),
      keywords,
      icon: 'checkpoint',
      active: cp.id === ctx.activeCheckpointId,
      action: { type: 'jump-checkpoint', checkpointId: cp.id },
    }
  })

  const maneuverItems: CockpitCommandItem[] = MANEUVER_ORDER.map((id) => {
    const guide = MANEUVER_GUIDES[id]
    return {
      id: `maneuver:${id}`,
      label: guide.title,
      subtitle: guide.portUnionSpot,
      badge: `${guide.steps.length} steps`,
      keywords: [guide.subtitle, guide.portUnionSpot, guide.autoFailRule, id.replace(/-/g, ' ')],
      icon: 'maneuver',
      action: { type: 'open-maneuver', maneuverId: id },
    }
  })

  const routeItems: CockpitCommandItem[] = ctx.routes.map((r, idx) => ({
    id: `route:${r.id}`,
    label: `Route ${idx === 0 ? 'A' : 'B'}: ${r.name}`,
    subtitle: `${r.tagline} · ${r.durationLabel}`,
    badge: r.id === ctx.activeRoute.id ? 'Active' : r.difficulty,
    keywords: [r.badge, r.tagline, r.difficulty, idx === 0 ? 'route a' : 'route b'],
    icon: 'route',
    active: r.id === ctx.activeRoute.id,
    action: { type: 'select-route', routeId: r.id },
  }))

  const controlItems: CockpitCommandItem[] = [
    {
      id: 'action:toggle-play',
      label: ctx.isPlaying ? 'Pause Drive Simulation' : 'Start Drive Simulation',
      subtitle: ctx.isPlaying ? 'Hold position on current street' : 'Resume automated G2 drive',
      shortcut: 'Space',
      keywords: ['play', 'pause', 'drive', 'stop', 'resume'],
      icon: 'play',
      action: { type: 'toggle-play' },
    },
    {
      id: 'action:restart',
      label: 'Restart Active Route from Port Union Plaza',
      subtitle: `Reset to 0 m on ${ctx.activeRoute.name}`,
      keywords: ['reset', 'restart', 'replay', 'start over', 'beginning'],
      icon: 'restart',
      action: { type: 'restart' },
    },
    {
      id: 'action:cycle-speed',
      label: `Cycle Playback Speed (Currently ${ctx.speedMultiplier}×)`,
      subtitle: 'Step through 0.5×, 1×, 1.5×, 2×, 4×',
      keywords: ['speed', 'fast', 'slow', 'multiplier', 'tempo'],
      icon: 'speed',
      action: { type: 'cycle-speed' },
    },
    {
      id: 'action:layout-split',
      label: 'View: Tesla Split-Screen (3D FSD + Map)',
      subtitle: 'Resizable 3D cockpit beside live vector navigation',
      badge: ctx.layoutMode === 'split' ? 'Active' : undefined,
      shortcut: 'v',
      keywords: ['split', 'layout', 'view', 'dual', 'cockpit'],
      icon: 'layout',
      active: ctx.layoutMode === 'split',
      action: { type: 'set-layout', layout: 'split' },
    },
    {
      id: 'action:layout-fsd',
      label: 'View: Fullscreen 3D FSD Visualization',
      subtitle: 'Focus exclusively on the 3D driving corridor & signs',
      badge: ctx.layoutMode === 'fsd' ? 'Active' : undefined,
      keywords: ['fsd', '3d', 'fullscreen', 'view', 'cockpit'],
      icon: 'layout',
      active: ctx.layoutMode === 'fsd',
      action: { type: 'set-layout', layout: 'fsd' },
    },
    {
      id: 'action:layout-map',
      label: 'View: Fullscreen Interactive Navigation Map',
      subtitle: 'Full Port Union DriveTest street & aerial map',
      badge: ctx.layoutMode === 'map' ? 'Active' : undefined,
      keywords: ['map', 'navigation', 'fullscreen', 'view'],
      icon: 'layout',
      active: ctx.layoutMode === 'map',
      action: { type: 'set-layout', layout: 'map' },
    },
    {
      id: 'action:theme-day',
      label: 'Map & HUD Style: Tesla Day Vector',
      subtitle: 'Crisp bright daylight 3D cockpit + Positron map',
      badge: ctx.mapTheme === 'day' ? 'Active' : undefined,
      keywords: ['day', 'light', 'theme', 'bright', 'vector'],
      icon: 'theme',
      active: ctx.mapTheme === 'day',
      action: { type: 'set-theme', theme: 'day' },
    },
    {
      id: 'action:theme-night',
      label: 'Map & HUD Style: Tesla Dark Mode',
      subtitle: 'Obsidian dark cockpit + night vector map',
      badge: ctx.mapTheme === 'night' ? 'Active' : undefined,
      keywords: ['dark', 'night', 'theme', 'obsidian'],
      icon: 'theme',
      active: ctx.mapTheme === 'night',
      action: { type: 'set-theme', theme: 'night' },
    },
    {
      id: 'action:theme-satellite',
      label: 'Map Style: Real 8 cm Aerial Satellite Imagery',
      subtitle: 'City of Toronto orthoimagery for curb & lane markings',
      badge: ctx.mapTheme === 'satellite' ? 'Active' : undefined,
      keywords: ['satellite', 'aerial', 'imagery', 'ortho', 'photo'],
      icon: 'theme',
      active: ctx.mapTheme === 'satellite',
      action: { type: 'set-theme', theme: 'satellite' },
    },
    {
      id: 'action:toggle-camera',
      label:
        ctx.fsdCameraStyle === 'chase'
          ? 'Switch 3D Camera to Driver POV'
          : 'Switch 3D Camera to Chase Cam',
      subtitle:
        ctx.fsdCameraStyle === 'chase'
          ? 'Hood-level driver perspective'
          : 'Elevated Tesla FSD chase perspective',
      keywords: ['camera', 'pov', 'chase', 'driver', 'perspective'],
      icon: 'camera',
      action: { type: 'toggle-camera-style' },
    },
    {
      id: 'action:cycle-vehicle',
      label: `Switch 3D Vehicle (Current: ${vehicleLabel(ctx.playerVehicle)})`,
      subtitle: 'Cycle Tesla Model S, Pearl Coupe, and Midnight Sedan',
      keywords: ['car', 'vehicle', 'tesla', 'coupe', 'sedan', 'model'],
      icon: 'vehicle',
      action: { type: 'cycle-vehicle' },
    },
    {
      id: 'action:toggle-quiz',
      label: ctx.quizMode ? 'Disable Port Union Quiz Mode' : 'Enable Port Union Quiz Mode',
      subtitle: 'Pause at examiner traps for real G2 decision checks',
      badge: ctx.quizMode ? 'ON' : 'OFF',
      keywords: ['quiz', 'exam', 'examiner', 'test', 'trap', 'questions'],
      icon: 'quiz',
      active: ctx.quizMode,
      action: { type: 'toggle-quiz' },
    },
    {
      id: 'action:toggle-voice',
      label: ctx.voiceEnabled ? 'Mute Voice Coach' : 'Enable Voice Coach',
      subtitle: 'Spoken turn-by-turn Port Union examiner cues',
      badge: ctx.voiceEnabled ? 'ON' : 'OFF',
      keywords: ['voice', 'audio', 'speech', 'coach', 'sound', 'mute'],
      icon: 'voice',
      active: ctx.voiceEnabled,
      action: { type: 'toggle-voice' },
    },
    {
      id: 'action:toggle-road-view',
      label: 'Open Road Markings & Lane Rules Studio',
      subtitle: 'Inspect curb rules, yellow lines & right-lane return rules',
      shortcut: 'r',
      keywords: ['road', 'markings', 'lanes', 'curb', 'rules', 'diagram'],
      icon: 'road',
      action: { type: 'toggle-road-view' },
    },
    {
      id: 'action:toggle-drawer',
      label: 'Open Route Steps & Pass Traps Drawer',
      subtitle: `${ctx.activeRoute.checkpoints.length} checkpoints on ${ctx.activeRoute.name}`,
      keywords: ['steps', 'drawer', 'list', 'traps', 'checkpoints', 'itinerary'],
      icon: 'drawer',
      action: { type: 'toggle-drawer' },
    },
  ]

  return [
    {
      id: 'checkpoints',
      label: `Jump to Checkpoint · ${ctx.activeRoute.name}`,
      items: checkpointItems,
    },
    {
      id: 'maneuvers',
      label: 'G2 Maneuver Studios',
      items: maneuverItems,
    },
    {
      id: 'routes',
      label: 'Switch Port Union Route',
      items: routeItems,
    },
    {
      id: 'controls',
      label: 'Cockpit Views & Controls',
      items: controlItems,
    },
  ]
}

export function resolveCockpitCommand(
  groups: readonly CockpitCommandGroup[],
  commandId: string,
): CockpitCommandItem | undefined {
  for (const group of groups) {
    const match = group.items.find((item) => item.id === commandId)
    if (match) return match
  }
  return undefined
}
