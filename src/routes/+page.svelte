<script lang="ts">
  import { Effect, Layer, ManagedRuntime } from 'effect'
  import { onDestroy, onMount } from 'svelte'
  import DrivingHUD, { type ViewSurface } from '$lib/components/DrivingHUD.svelte'
  import GtaMinimap from '$lib/components/GtaMinimap.svelte'
  import ManeuverModal from '$lib/components/ManeuverModal.svelte'
  import MapCanvas from '$lib/components/MapCanvas.svelte'
  import NavBanner from '$lib/components/NavBanner.svelte'
  import PlaybackDock from '$lib/components/PlaybackDock.svelte'
  import QuizCard from '$lib/components/QuizCard.svelte'
  import RoadMarkingsView from '$lib/components/RoadMarkingsView.svelte'
  import RouteDrawer from '$lib/components/RouteDrawer.svelte'
  import WorldCanvas from '$lib/components/WorldCanvas.svelte'
  import { G2_ROUTES } from '$lib/data/routes'
  import type { CameraMode, ManeuverGuideId, MapTheme } from '$lib/domain/schema'
  import { buildRouteIndex } from '$lib/engine/geo'
  import {
    computeReadinessScore,
    offsetPathIntoRightLane,
    selectBannerCheckpoint,
    type SimFrame,
    type SimMachineState,
    SimulationEngine,
    SimulationEngineLive,
  } from '$lib/engine/simulation'
  import { TrafficWorld, TrafficWorldLive, type WorldSnapshot } from '$lib/engine/traffic'
  import {
    EMPTY_PROGRESS,
    ProgressStore,
    ProgressStoreBrowserLive,
  } from '$lib/services/progressStore'
  import { VoiceCoach, VoiceCoachBrowserLive } from '$lib/services/voiceCoach'
  import type { PlayerVehicleId } from '$lib/three/worldEngine'

  const AppRuntimeLayer = Layer.mergeAll(
    SimulationEngineLive,
    TrafficWorldLive,
    VoiceCoachBrowserLive,
    ProgressStoreBrowserLive,
  )

  const AppRuntime = ManagedRuntime.make(AppRuntimeLayer)

  function runApp<A, E>(
    eff: Effect.Effect<A, E, SimulationEngine | TrafficWorld | VoiceCoach | ProgressStore>,
  ): A {
    return AppRuntime.runSync(eff)
  }

  let activeRouteId = $state(G2_ROUTES[0].id)
  const route = $derived(G2_ROUTES.find((r) => r.id === activeRouteId) ?? G2_ROUTES[0])
  const routeIndex = $derived(buildRouteIndex(route.coordinates))
  const rightLaneRouteCoords = $derived(
    offsetPathIntoRightLane(route, routeIndex, 0, routeIndex.totalLengthM, 10),
  )

  const savedProgress = runApp(
    Effect.gen(function* () {
      const store = yield* ProgressStore
      return yield* store.load().pipe(Effect.orElseSucceed(() => EMPTY_PROGRESS))
    }),
  )

  let simState: SimMachineState = $state(
    runApp(
      Effect.gen(function* () {
        const engine = yield* SimulationEngine
        return yield* engine.createInitialState(G2_ROUTES[0], savedProgress.answeredQuizzes)
      }),
    ),
  )

  let worldElapsedSec = $state(0)

  // Default to Full-Screen GTA 3D Chase View built from scratch on real Port Union OSM + Poly Haven PBR!
  let viewSurface: ViewSurface = $state('chase')
  let playerVehicle: PlayerVehicleId = $state('coupe')
  let cameraMode: CameraMode = $state('3d-nav')
  let mapTheme: MapTheme = $state('satellite')
  let cameraLocked = $state(true)
  let quizMode = $state(false)
  let voiceEnabled = $state(false)
  let roadViewExpanded = $state(false)
  let activeManeuverId: ManeuverGuideId | null = $state(null)
  let drawerOpen = $state(false)

  const frame: SimFrame = $derived(
    runApp(
      Effect.gen(function* () {
        const engine = yield* SimulationEngine
        return yield* engine.computeFrame(route, routeIndex, simState)
      }),
    ),
  )

  const world: WorldSnapshot = $derived(
    runApp(
      Effect.gen(function* () {
        const tw = yield* TrafficWorld
        return yield* tw.computeWorld(route, routeIndex, worldElapsedSec, simState.distanceM)
      }),
    ),
  )

  const readiness = $derived(computeReadinessScore(route, simState.answeredQuizzes))

  const activeQuizCheckpoint = $derived(
    simState.activeQuizCheckpointId
      ? (route.checkpoints.find((c) => c.id === simState.activeQuizCheckpointId) ?? null)
      : null,
  )

  let lastSpokenCpId = ''
  $effect(() => {
    const cp = frame.activeCheckpoint
    if (!voiceEnabled || !simState.isPlaying || cp.id === lastSpokenCpId) return
    lastSpokenCpId = cp.id
    runApp(
      Effect.gen(function* () {
        const coach = yield* VoiceCoach
        yield* coach.speak(cp.voiceCue).pipe(Effect.ignore)
      }),
    )
  })

  let lastSavedKey = ''
  $effect(() => {
    const qCount = Object.keys(simState.answeredQuizzes).length
    const vCount = simState.visitedCheckpoints.size
    const saveKey = `${qCount}:${vCount}`
    if (saveKey === lastSavedKey) return
    lastSavedKey = saveKey
    const snapshot = {
      answeredQuizzes: { ...simState.answeredQuizzes },
      visitedCheckpoints: [...simState.visitedCheckpoints],
    }
    runApp(
      Effect.gen(function* () {
        const store = yield* ProgressStore
        yield* store.save(snapshot).pipe(Effect.ignore)
      }),
    )
  })

  let rafId = 0
  let lastTickMs = 0
  let lastWorldPushMs = 0

  function tick(nowMs: number) {
    if (lastTickMs === 0) lastTickMs = nowMs
    const dt = Math.min(0.25, (nowMs - lastTickMs) / 1000)
    lastTickMs = nowMs

    const isMoving =
      simState.isPlaying && !simState.completed && simState.activeQuizCheckpointId === null

    // When parked/idle, pace ambient traffic/pedestrians at ~15Hz so CPU/battery stay ultra-cool
    if (isMoving || nowMs - lastWorldPushMs >= 66) {
      const worldDt = isMoving ? dt : Math.min(0.15, (nowMs - lastWorldPushMs) / 1000)
      lastWorldPushMs = nowMs
      worldElapsedSec += worldDt * (simState.isPlaying ? Math.min(2, simState.speedMultiplier) : 0.75)
    }

    if (isMoving) {
      simState = runApp(
        Effect.gen(function* () {
          const engine = yield* SimulationEngine
          return yield* engine.step(route, routeIndex, simState, dt, { quizMode })
        }),
      )
    }

    rafId = window.requestAnimationFrame(tick)
  }

  function handleKeydown(ev: KeyboardEvent) {
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return
    if (ev.code === 'Space') {
      ev.preventDefault()
      togglePlay()
    } else if (ev.code === 'ArrowRight') {
      nextCheckpoint()
    } else if (ev.code === 'ArrowLeft') {
      prevCheckpoint()
    } else if (ev.key.toLowerCase() === 'r') {
      roadViewExpanded = !roadViewExpanded
    } else if (ev.key.toLowerCase() === 'v') {
      viewSurface = viewSurface === 'chase' ? 'driver' : viewSurface === 'driver' ? 'map' : 'chase'
    }
  }

  onMount(() => {
    rafId = window.requestAnimationFrame(tick)
    window.addEventListener('keydown', handleKeydown)
  })

  onDestroy(() => {
    if (typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('keydown', handleKeydown)
      runApp(
        Effect.gen(function* () {
          const coach = yield* VoiceCoach
          yield* coach.cancel()
        }),
      )
    }
  })

  function selectRoute(routeId: string) {
    if (routeId === activeRouteId) return
    activeRouteId = routeId
    const nextRoute = G2_ROUTES.find((r) => r.id === routeId) ?? G2_ROUTES[0]
    simState = runApp(
      Effect.gen(function* () {
        const engine = yield* SimulationEngine
        return yield* engine.createInitialState(nextRoute, simState.answeredQuizzes)
      }),
    )
    cameraLocked = true
    lastSpokenCpId = ''
  }

  function togglePlay() {
    if (simState.completed || frame.progress >= 0.995) {
      restart(true)
      return
    }
    simState = { ...simState, isPlaying: !simState.isPlaying }
    if (!simState.isPlaying) {
      runApp(
        Effect.gen(function* () {
          const coach = yield* VoiceCoach
          yield* coach.cancel()
        }),
      )
    }
  }

  function restart(autoPlay = false) {
    const keepSpeed = simState.speedMultiplier
    const fresh = runApp(
      Effect.gen(function* () {
        const engine = yield* SimulationEngine
        return yield* engine.createInitialState(route, simState.answeredQuizzes)
      }),
    )
    simState = { ...fresh, speedMultiplier: keepSpeed, isPlaying: autoPlay }
    cameraLocked = true
    lastSpokenCpId = ''
  }

  function jumpToCheckpoint(checkpointId: string) {
    simState = runApp(
      Effect.gen(function* () {
        const engine = yield* SimulationEngine
        return yield* engine
          .jumpToCheckpoint(route, simState, checkpointId)
          .pipe(Effect.orElseSucceed(() => simState))
      }),
    )
    cameraLocked = true
  }

  function prevCheckpoint() {
    const idx = route.checkpoints.findIndex((c) => c.id === frame.activeCheckpoint.id)
    const prev = route.checkpoints[Math.max(0, idx - 1)]
    if (prev) jumpToCheckpoint(prev.id)
  }

  function nextCheckpoint() {
    const idx = route.checkpoints.findIndex((c) => c.id === frame.activeCheckpoint.id)
    const next = route.checkpoints[Math.min(route.checkpoints.length - 1, idx + 1)]
    if (next) jumpToCheckpoint(next.id)
  }

  function seek(distanceM: number) {
    simState = runApp(
      Effect.gen(function* () {
        const engine = yield* SimulationEngine
        return yield* engine.seekDistance(route, routeIndex, simState, distanceM)
      }),
    )
  }

  function cycleSpeed() {
    const speeds = [0.5, 1, 1.5, 2, 4]
    const idx = speeds.indexOf(simState.speedMultiplier)
    const next = speeds[(idx + 1) % speeds.length]
    simState = { ...simState, speedMultiplier: next }
  }

  function cycleVehicle() {
    const cars: PlayerVehicleId[] = ['coupe', 'tesla', 'hatchback']
    playerVehicle = cars[(cars.indexOf(playerVehicle) + 1) % cars.length]
  }

  function cycleCamera() {
    if (viewSurface !== 'map') {
      viewSurface = viewSurface === 'chase' ? 'driver' : 'chase'
      return
    }
    const modes: CameraMode[] = ['3d-nav', '2d-follow', 'overview']
    const next = modes[(modes.indexOf(cameraMode) + 1) % modes.length]
    cameraMode = next
    cameraLocked = next !== 'overview'
  }

  function submitQuizAnswer(selectedIndex: 0 | 1 | 2) {
    if (!simState.activeQuizCheckpointId) return
    const cpId = simState.activeQuizCheckpointId
    simState = runApp(
      Effect.gen(function* () {
        const engine = yield* SimulationEngine
        return yield* engine
          .answerQuiz(route, simState, cpId, selectedIndex)
          .pipe(Effect.orElseSucceed(() => simState))
      }),
    )
  }
</script>

<main class="relative w-full h-[100dvh] overflow-hidden bg-slate-950">
  {#if viewSurface === 'map'}
    <!-- Full-Screen Real 8cm Aerial / 3D Vector Map Mode -->
    <MapCanvas
      {route}
      {routeIndex}
      {frame}
      {world}
      {cameraMode}
      {mapTheme}
      {cameraLocked}
      onUserPan={() => (cameraLocked = false)}
      onSelectCheckpoint={jumpToCheckpoint}
    />
  {:else}
    <!-- Full-Screen Pure Three.js GTA-Style 3D PBR Driving World (Real GLBs + Poly Haven HDRI + PBR Asphalt) -->
    <WorldCanvas
      {route}
      {rightLaneRouteCoords}
      {frame}
      {world}
      cameraStyle={viewSurface}
      {mapTheme}
      {playerVehicle}
    />
    <!-- Sleek GTA Corner Live Aerial GPS Minimap -->
    <GtaMinimap {frame} {mapTheme} onExpandToFullMap={() => (viewSurface = 'map')} />
  {/if}

  <!-- Top CarPlay Emerald Navigation Banner + Attached Live Lane Arrows -->
  <NavBanner {frame} onOpenRoadView={() => (roadViewExpanded = true)} />

  <!-- Automotive Radial Speedometer, Live Steering Wheel, Right Utility Rail & Traffic Alerts -->
  <DrivingHUD
    routes={G2_ROUTES}
    {activeRouteId}
    {frame}
    {world}
    {viewSurface}
    {playerVehicle}
    {cameraMode}
    {mapTheme}
    {cameraLocked}
    {voiceEnabled}
    onSelectRoute={selectRoute}
    onChangeViewSurface={(v) => (viewSurface = v)}
    onCycleVehicle={cycleVehicle}
    onChangeTheme={(theme) => (mapTheme = theme)}
    onCycleCamera={cycleCamera}
    onRecenter={() => {
      if (cameraMode === 'overview') cameraMode = '3d-nav'
      cameraLocked = true
    }}
    onToggleVoice={() => (voiceEnabled = !voiceEnabled)}
    onOpenManeuver={(id) => (activeManeuverId = id)}
  />

  <!-- On-Demand Slide-Over Route Steps / Maneuvers / Pass Traps Drawer -->
  <RouteDrawer
    {route}
    activeCheckpointId={frame.activeCheckpoint.id}
    visitedIds={simState.visitedCheckpoints}
    answeredQuizzes={simState.answeredQuizzes}
    open={drawerOpen}
    onClose={() => (drawerOpen = false)}
    onJumpToCheckpoint={(id) => {
      jumpToCheckpoint(id)
      drawerOpen = false
    }}
    onOpenManeuver={(id) => {
      activeManeuverId = id
      drawerOpen = false
    }}
  />

  <!-- Cinematic Single-Row Floating Timeline & Playback Capsule -->
  <PlaybackDock
    {route}
    {frame}
    mapTheme={viewSurface === 'map' ? mapTheme : 'night'}
    isPlaying={simState.isPlaying}
    speedMultiplier={simState.speedMultiplier}
    {quizMode}
    readinessPercent={readiness.percent}
    {drawerOpen}
    onTogglePlay={togglePlay}
    onPrevCheckpoint={prevCheckpoint}
    onNextCheckpoint={nextCheckpoint}
    onCycleSpeed={cycleSpeed}
    onSeek={seek}
    onToggleQuizMode={() => (quizMode = !quizMode)}
    onOpenRoadView={() => (roadViewExpanded = true)}
    onToggleDrawer={() => (drawerOpen = !drawerOpen)}
  />

  {#if roadViewExpanded}
    <RoadMarkingsView
      checkpoint={selectBannerCheckpoint(frame)}
      {frame}
      {mapTheme}
      expanded={true}
      onSwitchToSatellite={() => {
        mapTheme = 'satellite'
        viewSurface = 'map'
      }}
      onToggleExpand={() => (roadViewExpanded = false)}
    />
  {/if}

  {#if activeQuizCheckpoint}
    <QuizCard
      checkpoint={activeQuizCheckpoint}
      readinessPercent={readiness.percent}
      onSubmitAnswer={submitQuizAnswer}
    />
  {/if}

  <ManeuverModal
    activeId={activeManeuverId}
    onSelect={(id) => (activeManeuverId = id)}
    onClose={() => (activeManeuverId = null)}
  />
</main>
