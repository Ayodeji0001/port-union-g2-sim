<script lang="ts">
  import {
    Car,
    Columns2,
    GraduationCap,
    ListChecks,
    Map as MapIcon,
    Moon,
    Pause,
    Play,
    SkipBack,
    SkipForward,
    Sun,
    Volume2,
    VolumeX,
  } from 'lucide-svelte'
  import type { CockpitLayout, G2Route, MapTheme } from '$lib/domain/schema'
  import { formatDistance } from '$lib/engine/geo'
  import type { SimFrame } from '$lib/engine/simulation'
  import type { PlayerVehicleId } from '$lib/three/worldEngine'

  interface Props {
    route: G2Route
    frame: SimFrame
    layoutMode: CockpitLayout
    mapTheme: MapTheme
    playerVehicle: PlayerVehicleId
    isPlaying: boolean
    speedMultiplier: number
    quizMode: boolean
    readinessPercent: number
    voiceEnabled: boolean
    drawerOpen: boolean
    onTogglePlay: () => void
    onPrevCheckpoint: () => void
    onNextCheckpoint: () => void
    onCycleSpeed: () => void
    onSeek: (distanceM: number) => void
    onChangeLayout: (mode: CockpitLayout) => void
    onCycleVehicle: () => void
    onToggleDarkMode: () => void
    onToggleVoice: () => void
    onToggleQuizMode: () => void
    onToggleDrawer: () => void
  }

  let {
    route,
    frame,
    layoutMode,
    mapTheme,
    playerVehicle,
    isPlaying,
    speedMultiplier,
    quizMode,
    readinessPercent,
    voiceEnabled,
    drawerOpen,
    onTogglePlay,
    onPrevCheckpoint,
    onNextCheckpoint,
    onCycleSpeed,
    onSeek,
    onChangeLayout,
    onCycleVehicle,
    onToggleDarkMode,
    onToggleVoice,
    onToggleQuizMode,
    onToggleDrawer,
  }: Props = $props()

  const isDark = $derived(mapTheme === 'night')

  function handleSliderInput(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement
    onSeek(Number(input.value))
  }
</script>

<!-- Map-Harmonized Full-Width Bottom Control Bar (Adapts Cleanly to Day Positron & Dark Obsidian Map!) -->
<footer
  data-testid="playback-dock"
  class={`shrink-0 z-30 border-t pb-safe px-2.5 sm:px-4 backdrop-blur-xl transition-colors duration-200 ${
    isDark
      ? 'bg-[#141922]/96 text-slate-100 border-white/10'
      : 'bg-[#f8fafc]/96 text-slate-800 border-slate-900/10'
  }`}
>
  <!-- Mobile Compact Scrubber Row (< md) -->
  <div class="flex md:hidden items-center gap-2 pt-2 pb-1">
    <span
      class={`text-[10px] font-mono-num font-semibold w-9 shrink-0 ${
        isDark ? 'text-slate-400' : 'text-slate-500'
      }`}
    >
      {formatDistance(frame.distanceM)}
    </span>
    <div class="relative flex-1 h-4 flex items-center">
      <div
        class={`absolute inset-x-0 h-1 rounded-full overflow-hidden pointer-events-none ${
          isDark ? 'bg-white/14' : 'bg-slate-900/12'
        }`}
      >
        <div
          class="h-full rounded-full bg-blue-600"
          style={`width: ${(frame.progress * 100).toFixed(2)}%;`}
        ></div>
      </div>
      <input
        type="range"
        min={0}
        max={Math.round(frame.totalDistanceM)}
        value={Math.round(frame.distanceM)}
        oninput={handleSliderInput}
        aria-label="Route progress scrubber"
        class="sim-scrubber relative z-10 w-full"
      />
    </div>
    <span
      class={`text-[10px] font-mono-num font-semibold w-9 text-right shrink-0 ${
        isDark ? 'text-slate-500' : 'text-slate-400'
      }`}
    >
      {formatDistance(frame.totalDistanceM)}
    </span>
  </div>

  <!-- Main Single-Row Map-Native Control Bar -->
  <div class="h-12 md:h-14 flex items-center justify-between gap-2 sm:gap-3">
    <!-- Left: Transport + Speed + 3-View Layout Switcher -->
    <div class="flex items-center gap-1.5">
      <button
        type="button"
        data-testid="play-pause-btn"
        onclick={onTogglePlay}
        class="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-semibold text-xs shadow-xs cursor-pointer transition"
      >
        {#if isPlaying}
          <Pause class="w-3.5 h-3.5 fill-current" />
          <span>Pause</span>
        {:else}
          <Play class="w-3.5 h-3.5 fill-current" />
          <span>{frame.progress > 0.99 ? 'Replay' : 'Drive'}</span>
        {/if}
      </button>

      <button
        type="button"
        onclick={onPrevCheckpoint}
        aria-label="Previous checkpoint"
        title="Previous checkpoint"
        class={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center transition cursor-pointer ${
          isDark
            ? 'hover:bg-white/10 text-slate-300'
            : 'hover:bg-slate-900/7 text-slate-600'
        }`}
      >
        <SkipBack class="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onclick={onNextCheckpoint}
        aria-label="Next checkpoint"
        title="Next checkpoint"
        class={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center transition cursor-pointer ${
          isDark
            ? 'hover:bg-white/10 text-slate-300'
            : 'hover:bg-slate-900/7 text-slate-600'
        }`}
      >
        <SkipForward class="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        data-testid="speed-mult-btn"
        onclick={onCycleSpeed}
        title="Playback speed"
        class={`h-8 px-2.5 rounded-lg text-[11px] font-mono-num font-bold border transition cursor-pointer ${
          isDark
            ? 'bg-white/6 hover:bg-white/12 text-slate-100 border-white/10'
            : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-900/10 shadow-2xs'
        }`}
      >
        {speedMultiplier}×
      </button>

      <!-- Unified 3-View Layout Switcher: Split | FSD | Map -->
      <div
        class={`flex items-center rounded-xl p-0.5 border ${
          isDark
            ? 'bg-white/6 border-white/10'
            : 'bg-slate-900/[0.045] border-slate-900/10'
        }`}
        role="group"
        aria-label="Tesla display view mode"
      >
        <button
          type="button"
          data-testid="layout-split-btn"
          onclick={() => onChangeLayout('split')}
          title="Tesla Split-Screen (3D FSD + Navigation Map)"
          class={`inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[10.5px] font-semibold transition cursor-pointer ${
            layoutMode === 'split'
              ? 'bg-blue-600 text-white shadow-xs'
              : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          <Columns2 class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Split</span>
        </button>
        <button
          type="button"
          data-testid="layout-fsd-btn"
          onclick={() => onChangeLayout('fsd')}
          title="Fullscreen 3D Tesla FSD Visualization"
          class={`inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[10.5px] font-semibold transition cursor-pointer ${
            layoutMode === 'fsd'
              ? 'bg-blue-600 text-white shadow-xs'
              : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          <Car class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">FSD</span>
        </button>
        <button
          type="button"
          data-testid="layout-map-btn"
          onclick={() => onChangeLayout('map')}
          title="Fullscreen Navigation Map"
          class={`inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[10.5px] font-semibold transition cursor-pointer ${
            layoutMode === 'map'
              ? 'bg-blue-600 text-white shadow-xs'
              : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          <MapIcon class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Map</span>
        </button>
      </div>
    </div>

    <!-- Center: Desktop Precision Route Scrubber with Checkpoint Markers -->
    <div class="hidden md:flex items-center gap-2.5 flex-1 max-w-md">
      <span
        class={`text-[10.5px] font-mono-num font-semibold w-10 shrink-0 ${
          isDark ? 'text-slate-400' : 'text-slate-600'
        }`}
      >
        {formatDistance(frame.distanceM)}
      </span>
      <div class="relative flex-1 h-4 flex items-center">
        <div
          class={`absolute inset-x-0 h-1 rounded-full overflow-hidden pointer-events-none ${
            isDark ? 'bg-white/14' : 'bg-slate-900/12'
          }`}
        >
          <div
            class="h-full rounded-full bg-blue-600"
            style={`width: ${(frame.progress * 100).toFixed(2)}%;`}
          ></div>
        </div>
        {#each route.checkpoints as cp, idx}
          {#if idx > 0 && idx < route.checkpoints.length - 1}
            {@const pct = Math.min(99, Math.max(1, (cp.distanceM / frame.totalDistanceM) * 100))}
            {@const isManeuver =
              cp.kind === 'uphill-park' ||
              cp.kind === 'parallel-park' ||
              cp.kind === 'three-point-turn' ||
              cp.kind === 'lane-change'}
            {@const isStop = cp.kind === 'stop-sign'}
            <span
              class={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full ${
                isManeuver
                  ? `w-2 h-2 bg-amber-400 ring-1 ${isDark ? 'ring-slate-950' : 'ring-white'}`
                  : isStop
                    ? 'w-1.5 h-1.5 bg-red-500'
                    : isDark
                      ? 'w-1 h-1 bg-white/40'
                      : 'w-1 h-1 bg-slate-400'
              }`}
              style={`left: ${pct}%;`}
            ></span>
          {/if}
        {/each}
        <input
          type="range"
          min={0}
          max={Math.round(frame.totalDistanceM)}
          value={Math.round(frame.distanceM)}
          oninput={handleSliderInput}
          aria-label="Route progress scrubber"
          class="sim-scrubber relative z-10 w-full"
        />
      </div>
      <span
        class={`text-[10.5px] font-mono-num font-semibold w-10 text-right shrink-0 ${
          isDark ? 'text-slate-500' : 'text-slate-400'
        }`}
      >
        {formatDistance(frame.totalDistanceM)}
      </span>
    </div>

    <!-- Right: Vehicle Picker + Day/Dark + Voice + Quiz + Steps -->
    <div class="flex items-center gap-1.5">
      <button
        type="button"
        data-testid="vehicle-switch-btn"
        onclick={onCycleVehicle}
        title="Switch 3D Vehicle Model (Tesla Model S / Pearl Coupe / Midnight Sedan)"
        class={`h-8 px-2 rounded-lg text-[10px] font-bold uppercase tracking-[0.05em] border transition cursor-pointer ${
          isDark
            ? 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-900/10 shadow-2xs'
        }`}
      >
        {playerVehicle === 'tesla' ? 'TSLA' : playerVehicle === 'hatchback' ? 'SDN' : 'CAR'}
      </button>

      <button
        type="button"
        data-testid="lighting-toggle-btn"
        onclick={onToggleDarkMode}
        aria-label={isDark ? 'Switch to Tesla Day Mode' : 'Switch to Tesla Dark Mode'}
        title={isDark ? 'Tesla Dark Mode (Tap for Day)' : 'Tesla Day Mode (Tap for Dark)'}
        class={`inline-flex items-center gap-1 h-8 px-2 rounded-lg text-[10px] font-semibold uppercase tracking-[0.05em] border transition cursor-pointer ${
          isDark
            ? 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-900/10 shadow-2xs'
        }`}
      >
        {#if isDark}
          <Moon class="w-3.5 h-3.5 text-blue-400" />
          <span class="hidden lg:inline">Dark</span>
        {:else}
          <Sun class="w-3.5 h-3.5 text-amber-500" />
          <span class="hidden lg:inline">Day</span>
        {/if}
      </button>

      <button
        type="button"
        data-testid="voice-btn"
        onclick={onToggleVoice}
        aria-label={voiceEnabled ? 'Mute voice coach' : 'Enable voice coach'}
        title={voiceEnabled ? 'Voice Coach ON' : 'Voice Coach OFF'}
        class={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center border transition cursor-pointer ${
          voiceEnabled
            ? 'bg-blue-600 text-white border-blue-500'
            : isDark
              ? 'bg-white/6 hover:bg-white/12 text-slate-300 border-white/10'
              : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-900/10 shadow-2xs'
        }`}
      >
        {#if voiceEnabled}
          <Volume2 class="w-3.5 h-3.5" />
        {:else}
          <VolumeX class="w-3.5 h-3.5 opacity-75" />
        {/if}
      </button>

      <button
        type="button"
        data-testid="quiz-mode-btn"
        onclick={onToggleQuizMode}
        title="Toggle interactive Port Union Quiz Mode"
        class={`inline-flex items-center gap-1 h-8 px-2 sm:px-2.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
          quizMode
            ? 'bg-amber-400 text-slate-950 border-amber-500/40'
            : isDark
              ? 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-900/10 shadow-2xs'
        }`}
      >
        <GraduationCap class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">Quiz</span>
        {#if quizMode}
          <span class="text-[10px] font-mono-num">{readinessPercent}%</span>
        {/if}
      </button>

      <button
        type="button"
        data-testid="drawer-toggle-btn"
        onclick={onToggleDrawer}
        aria-label="Route steps and maneuvers"
        title={`Route Steps & Maneuvers (${route.checkpoints.length})`}
        class={`inline-flex items-center gap-1 h-8 px-2 sm:px-2.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
          drawerOpen
            ? 'bg-blue-600 text-white border-blue-500'
            : isDark
              ? 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-900/10 shadow-2xs'
        }`}
      >
        <ListChecks class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">Steps</span>
      </button>
    </div>
  </div>
</footer>
