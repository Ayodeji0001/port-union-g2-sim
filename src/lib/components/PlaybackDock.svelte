<script lang="ts">
  import {
    GraduationCap,
    ListChecks,
    Pause,
    Play,
    Route,
    SkipBack,
    SkipForward,
  } from 'lucide-svelte'
  import type { G2Route, MapTheme } from '$lib/domain/schema'
  import { formatDistance } from '$lib/engine/geo'
  import type { SimFrame } from '$lib/engine/simulation'

  interface Props {
    route: G2Route
    frame: SimFrame
    mapTheme: MapTheme
    isPlaying: boolean
    speedMultiplier: number
    quizMode: boolean
    readinessPercent: number
    drawerOpen: boolean
    onTogglePlay: () => void
    onPrevCheckpoint: () => void
    onNextCheckpoint: () => void
    onCycleSpeed: () => void
    onSeek: (distanceM: number) => void
    onToggleQuizMode: () => void
    onOpenRoadView: () => void
    onToggleDrawer: () => void
  }

  let {
    route,
    frame,
    mapTheme,
    isPlaying,
    speedMultiplier,
    quizMode,
    readinessPercent,
    drawerOpen,
    onTogglePlay,
    onPrevCheckpoint,
    onNextCheckpoint,
    onCycleSpeed,
    onSeek,
    onToggleQuizMode,
    onOpenRoadView,
    onToggleDrawer,
  }: Props = $props()

  const isDarkMap = $derived(mapTheme !== 'day')

  function handleSliderInput(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement
    onSeek(Number(input.value))
  }
</script>

<!-- Cinematic Floating Liquid-Glass Timeline & Transport Capsule -->
<div class="pointer-events-none fixed bottom-0 inset-x-0 z-30 pb-safe px-3 sm:px-4">
  <div
    data-testid="playback-dock"
    class={`pointer-events-auto max-w-xl mx-auto rounded-[26px] px-3 sm:px-4 pt-2.5 pb-2.5 transition ${
      isDarkMap
        ? 'glass-dark text-white border border-white/15'
        : 'glass-light text-slate-900 border border-white/80'
    }`}
  >
    <!-- Precision Timeline Scrubber with Embedded Checkpoint Diamonds -->
    <div class="flex items-center gap-2.5 mb-2 px-0.5">
      <span class="text-[10px] font-mono-num font-bold opacity-70 w-10 shrink-0">
        {formatDistance(frame.distanceM)}
      </span>

      <div class="relative flex-1 h-4 flex items-center">
        <!-- Track Background + Glowing Progress Fill -->
        <div class="absolute inset-x-0 h-1 rounded-full bg-slate-400/25 overflow-hidden pointer-events-none">
          <div
            class="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400"
            style={`width: ${(frame.progress * 100).toFixed(2)}%;`}
          ></div>
        </div>

        <!-- Checkpoint Marker Ticks (Amber = Maneuver, Red = Stop, Subtle = Turn) -->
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
                  ? 'w-2 h-2 bg-amber-400 ring-1 ring-slate-950/60'
                  : isStop
                    ? 'w-1.5 h-1.5 bg-red-500'
                    : 'w-1 h-1 bg-white/50'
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

      <span class="text-[10px] font-mono-num font-bold opacity-55 w-10 text-right shrink-0">
        {formatDistance(frame.totalDistanceM)}
      </span>
    </div>

    <!-- Single-Row Tactile Controls -->
    <div class="flex items-center justify-between gap-1">
      <div class="flex items-center gap-1">
        <button
          type="button"
          data-testid="play-pause-btn"
          onclick={onTogglePlay}
          class="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-gradient-to-b from-blue-500 to-blue-600 hover:from-blue-400 hover:to-blue-500 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-[0_6px_16px_-4px_rgba(37,99,235,0.65)] cursor-pointer transition"
        >
          {#if isPlaying}
            <Pause class="w-4 h-4 fill-current" />
            <span>Pause</span>
          {:else}
            <Play class="w-4 h-4 fill-current" />
            <span>{frame.progress > 0.99 ? 'Replay' : 'Drive'}</span>
          {/if}
        </button>

        <button
          type="button"
          onclick={onPrevCheckpoint}
          aria-label="Previous checkpoint"
          title="Previous checkpoint"
          class={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
            isDarkMap ? 'hover:bg-white/10 text-slate-200' : 'hover:bg-slate-900/6 text-slate-700'
          }`}
        >
          <SkipBack class="w-4 h-4" />
        </button>

        <button
          type="button"
          onclick={onNextCheckpoint}
          aria-label="Next checkpoint"
          title="Next checkpoint"
          class={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
            isDarkMap ? 'hover:bg-white/10 text-slate-200' : 'hover:bg-slate-900/6 text-slate-700'
          }`}
        >
          <SkipForward class="w-4 h-4" />
        </button>

        <button
          type="button"
          data-testid="speed-mult-btn"
          onclick={onCycleSpeed}
          title="Playback speed"
          class={`h-9 px-2.5 rounded-full text-xs font-mono-num font-extrabold transition cursor-pointer ${
            isDarkMap
              ? 'bg-white/10 hover:bg-white/15 text-white'
              : 'bg-slate-900/6 hover:bg-slate-900/12 text-slate-800'
          }`}
        >
          {speedMultiplier}×
        </button>
      </div>

      <div class="flex items-center gap-1">
        <button
          type="button"
          data-testid="road-view-btn"
          onclick={onOpenRoadView}
          title="Full Ontario Road Markings & Lane View"
          class={`inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full text-xs font-bold transition cursor-pointer ${
            isDarkMap
              ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-400/30'
              : 'bg-emerald-600/10 hover:bg-emerald-600/18 text-emerald-800 border border-emerald-600/20'
          }`}
        >
          <Route class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Markings</span>
        </button>

        <button
          type="button"
          data-testid="quiz-mode-btn"
          onclick={onToggleQuizMode}
          title="Toggle interactive Port Union Quiz Mode"
          class={`inline-flex items-center gap-1 h-9 px-2.5 sm:px-3 rounded-full text-xs font-bold transition cursor-pointer ${
            quizMode
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : isDarkMap
                ? 'bg-white/10 hover:bg-white/15 text-slate-200'
                : 'bg-slate-900/6 hover:bg-slate-900/12 text-slate-800'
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
          class={`inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-full text-xs font-bold transition cursor-pointer ${
            drawerOpen
              ? 'bg-white text-slate-950 shadow-sm'
              : isDarkMap
                ? 'bg-white/10 hover:bg-white/15 text-slate-200'
                : 'bg-slate-900/6 hover:bg-slate-900/12 text-slate-800'
          }`}
        >
          <ListChecks class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Steps</span>
        </button>
      </div>
    </div>
  </div>
</div>
