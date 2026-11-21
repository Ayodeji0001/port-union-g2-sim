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

<!-- Single-Row Floating Frosted-Glass Capsule Dock (Zero Clutter on Mobile & Desktop) -->
<div class="pointer-events-none fixed bottom-0 inset-x-0 z-30 pb-safe px-3 sm:px-4">
  <div
    data-testid="playback-dock"
    class={`pointer-events-auto max-w-xl mx-auto rounded-[24px] px-3 sm:px-4 pt-2 pb-2.5 transition ${
      isDarkMap
        ? 'glass-dark text-white border border-white/15'
        : 'glass-light text-slate-900 border border-white/80'
    }`}
  >
    <!-- Ultra-Clean Hairline Progress Scrubber -->
    <div class="flex items-center gap-2 mb-2 px-0.5">
      <span class="text-[10px] font-mono-num font-semibold opacity-65 w-10 shrink-0">
        {formatDistance(frame.distanceM)}
      </span>
      <input
        type="range"
        min={0}
        max={Math.round(frame.totalDistanceM)}
        value={Math.round(frame.distanceM)}
        oninput={handleSliderInput}
        aria-label="Route progress scrubber"
        class="sim-scrubber flex-1"
      />
      <span class="text-[10px] font-mono-num font-semibold opacity-55 w-10 text-right shrink-0">
        {formatDistance(frame.totalDistanceM)}
      </span>
    </div>

    <!-- Crisp Single-Row Action Bar (Fits 390px iPhone with Zero Wrapping) -->
    <div class="flex items-center justify-between gap-1">
      <div class="flex items-center gap-1">
        <button
          type="button"
          data-testid="play-pause-btn"
          onclick={onTogglePlay}
          class="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-md cursor-pointer transition"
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
              ? 'bg-slate-900 text-white shadow-sm'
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
