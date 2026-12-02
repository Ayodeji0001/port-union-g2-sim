<script lang="ts">
  import { Resizable, ResizableHandle, ResizablePanel } from '@ui-sdk/svelte/resizable'
  import {
    SegmentedControl,
    SegmentedControlIndicator,
    SegmentedControlItem,
  } from '@ui-sdk/svelte/segmented-control'
  import { useShortcut } from '@ui-sdk/svelte/shortcuts'
  import { Toast, ToastDescription, ToastRegion, ToastTitle, toast } from '@ui-sdk/svelte/toast'
  import { Effect, Layer, ManagedRuntime } from 'effect'
  import { onDestroy, onMount } from 'svelte'
  import CockpitCommandPalette from '$lib/components/CockpitCommandPalette.svelte'
  import ManeuverModal from '$lib/components/ManeuverModal.svelte'
  import MapCanvas from '$lib/components/MapCanvas.svelte'
  import QuizCard from '$lib/components/QuizCard.svelte'
  import RoadMarkingsView from '$lib/components/RoadMarkingsView.svelte'
  import RouteDrawer from '$lib/components/RouteDrawer.svelte'
  import TeslaBottomDock from '$lib/components/TeslaBottomDock.svelte'
  import TeslaNavCard from '$lib/components/TeslaNavCard.svelte'
  import TeslaTelemetryOverlay from '$lib/components/TeslaTelemetryOverlay.svelte'
  import WorldCanvas from '$lib/components/WorldCanvas.svelte'
  import { G2_ROUTES } from '$lib/data/routes'
  import { buildCockpitCommandGroups, type CockpitCommandItem } from '$lib/domain/commands'
  import type { CameraMode, CockpitLayout, ManeuverGuideId, MapTheme } from '$lib/domain/schema'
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
  import type { DriveCameraStyle, PlayerVehicleId } from '$lib/three/worldEngine'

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
    offsetPathIntoRightLane(route, routeIndex, 0, routeIndex.totalLengthM, 3.5),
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

  // Default to Tesla v12 Split-Screen (Left FSD 3D Driving Visualization + Right Clean Vector Navigation Map)
  let layoutMode = $state<CockpitLayout>('split')
  let fsdCameraStyle = $state<DriveCameraStyle>('chase')
  let playerVehicle = $state<PlayerVehicleId>('tesla')
  let cameraMode = $state<CameraMode>('3d-nav')
  let mapTheme = $state<MapTheme>('day')
  let cameraLocked = $state(true)
  let quizMode = $state(false)
  let voiceEnabled = $state(false)
  let roadViewExpanded = $state(false)
  let activeManeuverId: ManeuverGuideId | null = $state(null)
  let drawerOpen = $state(false)
  let commandPaletteOpen = $state(false)
  let isDesktop = $state(true)

  const isDark = $derived(mapTheme === 'night')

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
        return yield* tw.computeWorld(route, routeIndex, worldElapsedSec, simState.distanceM, {
          isDwelling: simState.isDwelling,
          dwellRemainingSec: simState.dwellRemainingSec,
          dwellCompletedIds: simState.dwellCompletedIds,
        })
      }),
    ),
  )

  const readiness = $derived(computeReadinessScore(route, simState.answeredQuizzes))

  const activeQuizCheckpoint = $derived(
    simState.activeQuizCheckpointId
      ? (route.checkpoints.find((c) => c.id === simState.activeQuizCheckpointId) ?? null)
      : null,
  )

  const commandGroups = $derived(
    buildCockpitCommandGroups({
      routes: G2_ROUTES,
      activeRoute: route,
      activeCheckpointId: frame.activeCheckpoint.id,
      isPlaying: simState.isPlaying,
      speedMultiplier: simState.speedMultiplier,
      layoutMode,
      mapTheme,
      playerVehicle,
      fsdCameraStyle,
      quizMode,
      voiceEnabled,
    }),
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

  // Declarative modal- & input-aware keyboard shortcuts via @ui-sdk/svelte/shortcuts
  useShortcut('mod+k', () => {
    commandPaletteOpen = !commandPaletteOpen
  })
  useShortcut('Space', () => togglePlay())
  useShortcut('ArrowRight', () => nextCheckpoint())
  useShortcut('ArrowLeft', () => prevCheckpoint())
  useShortcut('r', () => {
    roadViewExpanded = !roadViewExpanded
  })
  useShortcut('v', () => {
    layoutMode = layoutMode === 'split' ? 'fsd' : layoutMode === 'fsd' ? 'map' : 'split'
  })

  onMount(() => {
    rafId = window.requestAnimationFrame(tick)
    const mq = window.matchMedia('(min-width: 768px)')
    const syncViewport = () => {
      isDesktop = mq.matches
    }
    syncViewport()
    mq.addEventListener('change', syncViewport)
    return () => {
      mq.removeEventListener('change', syncViewport)
    }
  })

  onDestroy(() => {
    if (typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafId)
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
    const cars: PlayerVehicleId[] = ['tesla', 'coupe', 'hatchback']
    playerVehicle = cars[(cars.indexOf(playerVehicle) + 1) % cars.length]
  }

  function cycleMapCamera() {
    const modes: CameraMode[] = ['3d-nav', '2d-follow', 'overview']
    const next = modes[(modes.indexOf(cameraMode) + 1) % modes.length]
    cameraMode = next
    cameraLocked = next !== 'overview'
  }

  function toggleDarkMode() {
    mapTheme = mapTheme === 'night' ? 'day' : 'night'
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

  function showCockpitToast(title: string, description?: string) {
    toast(title, { description, duration: 2200 })
  }

  function executeCockpitCommand(item: CockpitCommandItem) {
    const action = item.action
    switch (action.type) {
      case 'jump-checkpoint':
        jumpToCheckpoint(action.checkpointId)
        showCockpitToast(item.label, item.subtitle)
        break
      case 'open-maneuver':
        activeManeuverId = action.maneuverId
        break
      case 'select-route':
        selectRoute(action.routeId)
        showCockpitToast(item.label, item.subtitle)
        break
      case 'toggle-play':
        togglePlay()
        break
      case 'restart':
        restart(false)
        showCockpitToast('Route Reset', `Back at 0 m on ${route.name}`)
        break
      case 'cycle-speed':
        cycleSpeed()
        showCockpitToast(`Playback Speed · ${simState.speedMultiplier}×`)
        break
      case 'set-layout':
        layoutMode = action.layout
        showCockpitToast(item.label)
        break
      case 'set-theme':
        mapTheme = action.theme
        if (action.theme === 'satellite' && layoutMode === 'fsd') layoutMode = 'split'
        showCockpitToast(item.label)
        break
      case 'cycle-vehicle':
        cycleVehicle()
        showCockpitToast(
          `Vehicle · ${playerVehicle === 'tesla' ? 'Tesla Model S' : playerVehicle === 'coupe' ? 'Pearl Coupe' : 'Midnight Sedan'}`,
        )
        break
      case 'toggle-camera-style':
        fsdCameraStyle = fsdCameraStyle === 'chase' ? 'driver' : 'chase'
        showCockpitToast(`3D Camera · ${fsdCameraStyle === 'driver' ? 'Driver POV' : 'Chase Cam'}`)
        break
      case 'toggle-quiz':
        quizMode = !quizMode
        showCockpitToast(`Port Union Quiz Mode · ${quizMode ? 'ON' : 'OFF'}`)
        break
      case 'toggle-voice':
        voiceEnabled = !voiceEnabled
        showCockpitToast(`Voice Coach · ${voiceEnabled ? 'ON' : 'Muted'}`)
        break
      case 'toggle-road-view':
        roadViewExpanded = !roadViewExpanded
        break
      case 'toggle-drawer':
        drawerOpen = !drawerOpen
        break
    }
  }
</script>

{#snippet fsdPane()}
  <WorldCanvas
    {route}
    {rightLaneRouteCoords}
    {frame}
    {world}
    cameraStyle={fsdCameraStyle}
    {mapTheme}
    {playerVehicle}
  />

  <!-- Integrated Tesla Driving Cluster (P R N D · Speed · Limit · FSD Steering · Live G2 Scenario Coach) -->
  <TeslaTelemetryOverlay
    {route}
    {frame}
    {world}
    {mapTheme}
    cameraStyle={fsdCameraStyle}
    onToggleCameraStyle={() =>
      (fsdCameraStyle = fsdCameraStyle === 'chase' ? 'driver' : 'chase')}
    onOpenManeuver={(id) => (activeManeuverId = id)}
  />

  <!-- In Fullscreen 3D mode, anchor Turn Card + Route A/B cleanly above the floating dock -->
  {#if layoutMode === 'fsd'}
    <div class="pointer-events-none absolute left-3.5 sm:left-5 bottom-[106px] md:bottom-[76px] z-20">
      <TeslaNavCard
        {frame}
        {mapTheme}
        compact={true}
        onOpenRoadView={() => (roadViewExpanded = true)}
      />
    </div>
    <SegmentedControl
      value={activeRouteId}
      onValueChange={(next) => {
        if (next) selectRoute(next)
      }}
      loop={true}
      aria-label="Port Union route switcher"
      class={`pointer-events-auto absolute right-3.5 sm:right-5 bottom-[106px] md:bottom-[76px] z-20 flex p-1 rounded-xl border backdrop-blur-2xl ${
        isDark
          ? 'bg-[#111113]/85 border-white/[0.08] shadow-lg'
          : 'bg-white/88 border-black/[0.08] shadow-sm'
      }`}
    >
      <SegmentedControlIndicator
        class={`rounded-lg ${isDark ? 'bg-white' : 'bg-neutral-950'}`}
      />
      {#each G2_ROUTES as r, idx}
        <SegmentedControlItem
          value={r.id}
          data-testid={`route-tab-${r.id}`}
          title={r.name}
          class={`relative z-10 w-8 h-7 rounded-lg text-[12px] font-medium transition-colors cursor-pointer outline-none ${
            r.id === activeRouteId
              ? isDark
                ? 'text-neutral-950'
                : 'text-white'
              : isDark
                ? 'text-white/55 hover:text-white'
                : 'text-neutral-500 hover:text-neutral-950'
          }`}
        >
          {idx === 0 ? 'A' : 'B'}
        </SegmentedControlItem>
      {/each}
    </SegmentedControl>
  {/if}
{/snippet}

{#snippet mapPane()}
  <MapCanvas
    routes={G2_ROUTES}
    {activeRouteId}
    {route}
    {routeIndex}
    {frame}
    {world}
    {cameraMode}
    {mapTheme}
    {cameraLocked}
    onSelectRoute={selectRoute}
    onChangeTheme={(theme) => (mapTheme = theme)}
    onCycleCamera={cycleMapCamera}
    onRecenter={() => {
      if (cameraMode === 'overview') cameraMode = '3d-nav'
      cameraLocked = true
    }}
    onUserPan={() => (cameraLocked = false)}
    onSelectCheckpoint={jumpToCheckpoint}
  />

  <!-- Quiet Turn-by-Turn Card (Top-Left of Map Pane) -->
  <div class="pointer-events-none absolute top-3.5 left-3.5 sm:top-4 sm:left-4 z-20">
    <TeslaNavCard
      {frame}
      {mapTheme}
      onOpenRoadView={() => (roadViewExpanded = true)}
    />
  </div>

  <!-- Minimal Floating Speed + Limit when in Fullscreen Map-only mode -->
  {#if layoutMode === 'map'}
    <div class="pointer-events-none absolute left-3.5 sm:left-5 bottom-[106px] md:bottom-[76px] z-20 flex items-center gap-2.5">
      <div
        data-testid="speed-limit-sign"
        class="w-11 rounded-lg bg-white text-neutral-950 border border-neutral-900/80 shadow-xs flex flex-col items-center justify-center py-1 px-0.5"
      >
        <span class="text-[6.5px] font-medium tracking-[0.08em] leading-none text-neutral-600">
          MAX
        </span>
        <span class="text-[18px] font-semibold font-mono-num leading-none tracking-tight mt-0.5">
          {frame.speedLimitKmh}
        </span>
      </div>
      <div
        class={`px-3.5 py-2 rounded-2xl border backdrop-blur-2xl flex items-baseline gap-1.5 ${
          isDark
            ? 'bg-[#111113]/85 text-white border-white/[0.08]'
            : 'bg-white/88 text-neutral-950 border-black/[0.08] shadow-sm'
        }`}
      >
        <span data-testid="live-speed" class="text-2xl font-light font-mono-num leading-none tracking-tight">
          {frame.speedKmh}
        </span>
        <span class="text-[11px] font-normal opacity-50">km/h · {frame.gear}</span>
      </div>
    </div>
  {/if}
{/snippet}

<!-- Full-Bleed Minimalist Spatial Cockpit: Hairline Resizable Split + Floating Capsule Dock -->
<main
  class={`relative flex flex-col w-full h-[100dvh] overflow-hidden transition-colors duration-300 ${
    isDark ? 'bg-[#0a0a0b]' : 'bg-[#f6f6f4]'
  }`}
>
  <div class="relative flex-1 min-h-0 flex overflow-hidden">
    {#if layoutMode === 'split'}
      {#key isDesktop}
        <Resizable
          orientation={isDesktop ? 'horizontal' : 'vertical'}
          autoSaveId={isDesktop ? 'port-union-split-desktop' : 'port-union-split-mobile'}
          class="flex-1 min-h-0 flex w-full h-full overflow-hidden"
        >
          <ResizablePanel
            id="fsd"
            defaultSize={isDesktop ? 44 : 54}
            minSize={26}
            maxSize={74}
            aria-label="3D Driving Visualization"
            class="relative min-h-0 min-w-0 overflow-hidden"
          >
            {@render fsdPane()}
          </ResizablePanel>

          <ResizableHandle
            data-testid="split-resize-handle"
            aria-label="Resize 3D cockpit and navigation map"
            class={`group flex items-center justify-center transition-colors ${
              isDesktop ? 'w-px cursor-col-resize' : 'h-px cursor-row-resize'
            } ${
              isDark
                ? 'bg-white/[0.08] hover:bg-white/40 data-[dragging]:bg-white/60 focus-visible:bg-white/60'
                : 'bg-black/[0.08] hover:bg-black/35 data-[dragging]:bg-black/50 focus-visible:bg-black/50'
            }`}
          >
            <span
              class={`rounded-full opacity-0 group-hover:opacity-100 group-data-[dragging]:opacity-100 transition-opacity ${
                isDesktop ? 'w-[3px] h-7' : 'h-[3px] w-7'
              } ${isDark ? 'bg-white/70' : 'bg-neutral-900/60'}`}
            ></span>
          </ResizableHandle>

          <ResizablePanel
            id="map"
            defaultSize={isDesktop ? 56 : 46}
            minSize={26}
            maxSize={74}
            aria-label="Port Union Interactive Navigation Map"
            class="relative min-h-0 min-w-0 overflow-hidden"
          >
            {@render mapPane()}
          </ResizablePanel>
        </Resizable>
      {/key}
    {:else if layoutMode === 'fsd'}
      <section
        aria-label="3D Driving Visualization"
        class="relative w-full h-full flex-1 min-h-0 overflow-hidden"
      >
        {@render fsdPane()}
      </section>
    {:else}
      <section
        aria-label="Port Union Interactive Navigation Map"
        class="relative w-full h-full flex-1 min-h-0 overflow-hidden"
      >
        {@render mapPane()}
      </section>
    {/if}
  </div>

  <!-- Full-Width Tesla OS Bottom Control Bar -->
  <TeslaBottomDock
    {route}
    {frame}
    {layoutMode}
    {mapTheme}
    {playerVehicle}
    isPlaying={simState.isPlaying}
    speedMultiplier={simState.speedMultiplier}
    {quizMode}
    readinessPercent={readiness.percent}
    {voiceEnabled}
    {drawerOpen}
    onTogglePlay={togglePlay}
    onPrevCheckpoint={prevCheckpoint}
    onNextCheckpoint={nextCheckpoint}
    onCycleSpeed={cycleSpeed}
    onSeek={seek}
    onChangeLayout={(mode) => (layoutMode = mode)}
    onCycleVehicle={cycleVehicle}
    onToggleDarkMode={toggleDarkMode}
    onToggleVoice={() => (voiceEnabled = !voiceEnabled)}
    onToggleQuizMode={() => (quizMode = !quizMode)}
    onToggleDrawer={() => (drawerOpen = !drawerOpen)}
    onOpenCommandPalette={() => (commandPaletteOpen = true)}
  />

  <!-- On-Demand Slide-Over Route Steps / Maneuvers / Pass Traps Drawer -->
  <RouteDrawer
    {route}
    {mapTheme}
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

  {#if roadViewExpanded}
    <RoadMarkingsView
      checkpoint={selectBannerCheckpoint(frame)}
      {frame}
      {mapTheme}
      expanded={true}
      onSwitchToSatellite={() => {
        mapTheme = 'satellite'
        if (layoutMode === 'fsd') layoutMode = 'split'
      }}
      onToggleExpand={() => (roadViewExpanded = false)}
    />
  {/if}

  <QuizCard
    checkpoint={activeQuizCheckpoint}
    {mapTheme}
    readinessPercent={readiness.percent}
    onSubmitAnswer={submitQuizAnswer}
  />

  <ManeuverModal
    activeId={activeManeuverId}
    {mapTheme}
    onSelect={(id) => (activeManeuverId = id)}
    onClose={() => (activeManeuverId = null)}
  />

  <CockpitCommandPalette
    open={commandPaletteOpen}
    {mapTheme}
    groups={commandGroups}
    onClose={() => (commandPaletteOpen = false)}
    onExecute={executeCockpitCommand}
  />

  <ToastRegion side="bottom" align="center" maxVisible={2} aria-label="Cockpit notifications">
    {#snippet children(item)}
      <Toast
        data-testid="cockpit-toast"
        class={`w-full rounded-xl border px-3.5 py-2.5 shadow-xl backdrop-blur-2xl transition-all ${
          isDark
            ? 'bg-[#141416]/94 text-white border-white/[0.09]'
            : 'bg-neutral-950/94 text-white border-black/10'
        }`}
      >
        <ToastTitle class="text-[12.5px] font-medium leading-snug">{item.title}</ToastTitle>
        {#if item.description}
          <ToastDescription class="text-[11.5px] text-white/55 leading-snug mt-0.5">
            {item.description}
          </ToastDescription>
        {/if}
      </Toast>
    {/snippet}
  </ToastRegion>
</main>
