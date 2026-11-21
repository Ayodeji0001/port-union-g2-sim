<script lang="ts">
  import { Effect, Layer } from 'effect'
  import { onDestroy, onMount } from 'svelte'
  import DrivingHUD from '$lib/components/DrivingHUD.svelte'
  import ManeuverModal from '$lib/components/ManeuverModal.svelte'
  import MapCanvas from '$lib/components/MapCanvas.svelte'
  import NavBanner from '$lib/components/NavBanner.svelte'
  import PlaybackDock from '$lib/components/PlaybackDock.svelte'
  import QuizCard from '$lib/components/QuizCard.svelte'
  import RoadMarkingsView from '$lib/components/RoadMarkingsView.svelte'
  import RouteDrawer from '$lib/components/RouteDrawer.svelte'
  import { G2_ROUTES } from '$lib/data/routes'
  import type { CameraMode, ManeuverGuideId, MapTheme } from '$lib/domain/schema'
  import { buildRouteIndex } from '$lib/engine/geo'
  import {
    computeReadinessScore,
    type SimFrame,
    type SimMachineState,
    SimulationEngine,
    SimulationEngineLive,
  } from '$lib/engine/simulation'
  import {
    EMPTY_PROGRESS,
    ProgressStore,
    ProgressStoreBrowserLive,
  } from '$lib/services/progressStore'
  import { VoiceCoach, VoiceCoachBrowserLive } from '$lib/services/voiceCoach'

  const AppRuntimeLayer = Layer.mergeAll(
    SimulationEngineLive,
    VoiceCoachBrowserLive,
    ProgressStoreBrowserLive,
  )

  function runApp<A, E>(
    eff: Effect.Effect<A, E, SimulationEngine | VoiceCoach | ProgressStore>,
  ): A {
    return Effect.runSync(eff.pipe(Effect.provide(AppRuntimeLayer)))
  }

  let activeRouteId = $state(G2_ROUTES[0].id)
  const route = $derived(G2_ROUTES.find((r) => r.id === activeRouteId) ?? G2_ROUTES[0])
  const routeIndex = $derived(buildRouteIndex(route.coordinates))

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

  let cameraMode: CameraMode = $state('3d-nav')
  let mapTheme: MapTheme = $state('day')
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

  const readiness = $derived(computeReadinessScore(route, simState.answeredQuizzes))

  const activeQuizCheckpoint = $derived(
    simState.activeQuizCheckpointId
      ? (route.checkpoints.find((c) => c.id === simState.activeQuizCheckpointId) ?? null)
      : null,
  )

  // Speak voice coach cues when entering a new checkpoint while playing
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

  // Persist progress via Effect ProgressStore whenever quizzes or visited checkpoints update
  $effect(() => {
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

  // Main 60fps deterministic Effect-TS simulation loop
  let rafId = 0
  let lastTickMs = 0

  function tick(nowMs: number) {
    if (lastTickMs === 0) lastTickMs = nowMs
    const dt = (nowMs - lastTickMs) / 1000
    lastTickMs = nowMs

    if (simState.isPlaying && !simState.completed && simState.activeQuizCheckpointId === null) {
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
    }
  }

  onMount(() => {
    // Open drawer by default on wide desktop screens; keep collapsed on mobile for full-bleed map
    if (window.innerWidth >= 1120) {
      drawerOpen = true
    }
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
    if (simState.completed) {
      restart()
      simState = { ...simState, isPlaying: true }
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

  function restart() {
    simState = runApp(
      Effect.gen(function* () {
        const engine = yield* SimulationEngine
        return yield* engine.createInitialState(route, simState.answeredQuizzes)
      }),
    )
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

  function cycleCamera() {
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

<main class="relative w-full h-[100dvh] overflow-hidden bg-slate-200">
  <!-- Full-Bleed Google Maps-Style Interactive 3D Map -->
  <MapCanvas
    {route}
    {routeIndex}
    {frame}
    {cameraMode}
    {mapTheme}
    {cameraLocked}
    onUserPan={() => (cameraLocked = false)}
    onSelectCheckpoint={jumpToCheckpoint}
  />

  <!-- Top Google Maps Turn-by-Turn Navigation Banner -->
  <NavBanner
    routes={G2_ROUTES}
    {activeRouteId}
    {frame}
    {mapTheme}
    onSelectRoute={selectRoute}
    onChangeTheme={(theme) => (mapTheme = theme)}
  />

  <!-- Live Synchronized Road Markings & Lane PIP (Right side on mobile/desktop when drawer closed, top-left below banner on desktop when drawer open) -->
  <div
    class={`fixed z-20 transition-all ${
      drawerOpen
        ? 'right-2.5 sm:left-4 sm:right-auto top-36 sm:top-36'
        : 'right-2.5 sm:right-4 top-36 sm:top-36'
    }`}
  >
    {#if !roadViewExpanded}
      <RoadMarkingsView
        checkpoint={frame.activeCheckpoint}
        {frame}
        expanded={false}
        onToggleExpand={() => (roadViewExpanded = true)}
      />
    {/if}
  </div>

  <!-- Left Floating Speed Sign, Signals, Examiner Checks & Camera Toggle -->
  <DrivingHUD
    {frame}
    {cameraMode}
    {cameraLocked}
    onCycleCamera={cycleCamera}
    onRecenter={() => {
      if (cameraMode === 'overview') cameraMode = '3d-nav'
      cameraLocked = true
    }}
    onOpenManeuver={(id) => (activeManeuverId = id)}
  />

  <!-- Collapsible Desktop Side Rail / Mobile Bottom Sheet -->
  <RouteDrawer
    {route}
    activeCheckpointId={frame.activeCheckpoint.id}
    visitedIds={simState.visitedCheckpoints}
    answeredQuizzes={simState.answeredQuizzes}
    open={drawerOpen}
    onClose={() => (drawerOpen = false)}
    onJumpToCheckpoint={(id) => {
      jumpToCheckpoint(id)
      if (window.innerWidth < 640) drawerOpen = false
    }}
    onOpenManeuver={(id) => {
      activeManeuverId = id
      if (window.innerWidth < 640) drawerOpen = false
    }}
  />

  <!-- Bottom Playback & Feature Dock -->
  <PlaybackDock
    {route}
    {frame}
    isPlaying={simState.isPlaying}
    speedMultiplier={simState.speedMultiplier}
    {quizMode}
    readinessPercent={readiness.percent}
    {voiceEnabled}
    {drawerOpen}
    onTogglePlay={togglePlay}
    onRestart={restart}
    onPrevCheckpoint={prevCheckpoint}
    onNextCheckpoint={nextCheckpoint}
    onCycleSpeed={cycleSpeed}
    onSeek={seek}
    onToggleQuizMode={() => (quizMode = !quizMode)}
    onToggleVoice={() => (voiceEnabled = !voiceEnabled)}
    onOpenRoadView={() => (roadViewExpanded = true)}
    onToggleDrawer={() => (drawerOpen = !drawerOpen)}
  />

  <!-- Expanded Road Markings Studio Modal -->
  {#if roadViewExpanded}
    <RoadMarkingsView
      checkpoint={frame.activeCheckpoint}
      {frame}
      expanded={true}
      onToggleExpand={() => (roadViewExpanded = false)}
    />
  {/if}

  <!-- Interactive Quiz Me Decision Check Overlay -->
  {#if activeQuizCheckpoint}
    <QuizCard
      checkpoint={activeQuizCheckpoint}
      readinessPercent={readiness.percent}
      onSubmitAnswer={submitQuizAnswer}
    />
  {/if}

  <!-- Interactive 4-Maneuver Animated Visualizer Modal -->
  <ManeuverModal
    activeId={activeManeuverId}
    onSelect={(id) => (activeManeuverId = id)}
    onClose={() => (activeManeuverId = null)}
  />
</main>
