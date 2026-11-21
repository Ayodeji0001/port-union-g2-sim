<script lang="ts">
  import {
    GraduationCap,
    ListChecks,
    Pause,
    Play,
    RotateCcw,
    Route,
    SkipBack,
    SkipForward,
    Volume2,
    VolumeX,
  } from 'lucide-svelte'
  import type { G2Route } from '$lib/domain/schema'
  import { formatDistance } from '$lib/engine/geo'
  import type { SimFrame } from '$lib/engine/simulation'

  interface Props {
    route: G2Route
    frame: SimFrame
    isPlaying: boolean
    speedMultiplier: number
    quizMode: boolean
    readinessPercent: number
    voiceEnabled: boolean
    drawerOpen: boolean
    onTogglePlay: () => void
    onRestart: () => void
    onPrevCheckpoint: () => void
    onNextCheckpoint: () => void
    onCycleSpeed: () => void
    onSeek: (distanceM: number) => void
    onToggleQuizMode: () => void
    onToggleVoice: () => void
    onOpenRoadView: () => void
    onToggleDrawer: () => void
  }

  let {
    route,
    frame,
    isPlaying,
    speedMultiplier,
    quizMode,
    readinessPercent,
    voiceEnabled,
    drawerOpen,
    onTogglePlay,
    onRestart,
    onPrevCheckpoint,
    onNextCheckpoint,
    onCycleSpeed,
    onSeek,
    onToggleQuizMode,
    onToggleVoice,
    onOpenRoadView,
    onToggleDrawer,
  }: Props = $props()

  function handleSliderInput(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement
    onSeek(Number(input.value))
  }
</script>

<div class="pointer-events-none fixed bottom-0 inset-x-0 z-30 pb-safe px-2.5 sm:px-4">
  <div
    data-testid="playback-dock"
    class="pointer-events-auto max-w-3xl mx-auto rounded-2xl bg-slate-900/94 backdrop-blur-md text-white border border-slate-700/80 shadow-2xl px-3 py-2.5 sm:px-4 sm:py-3"
  >
    <!-- Interactive Scrubber with Checkpoint Ticks -->
    <div class="flex items-center gap-2.5 mb-2">
      <span class="text-[10.5px] font-mono-num text-slate-300 w-12 shrink-0">
        {formatDistance(frame.distanceM)}
      </span>
      <div class="relative flex-1 flex items-center">
        <input
          type="range"
          min={0}
          max={Math.round(frame.totalDistanceM)}
          value={Math.round(frame.distanceM)}
          oninput={handleSliderInput}
          aria-label="Route progress scrubber"
          class="w-full h-1.5 rounded-lg appearance-none bg-slate-700 accent-blue-500 cursor-pointer"
        />
      </div>
      <span class="text-[10.5px] font-mono-num text-slate-400 w-12 text-right shrink-0">
        {formatDistance(frame.totalDistanceM)}
      </span>
    </div>

    <!-- Primary Controls Row -->
    <div class="flex items-center justify-between gap-1.5 flex-wrap">
      <!-- Transport Cluster -->
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          data-testid="play-pause-btn"
          onclick={onTogglePlay}
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-md cursor-pointer transition"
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
          class="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
        >
          <SkipBack class="w-4 h-4" />
        </button>
        <button
          type="button"
          onclick={onNextCheckpoint}
          aria-label="Next checkpoint"
          title="Next checkpoint"
          class="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
        >
          <SkipForward class="w-4 h-4" />
        </button>
        <button
          type="button"
          onclick={onRestart}
          aria-label="Restart route"
          title="Restart route"
          class="hidden sm:inline-flex p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
        >
          <RotateCcw class="w-4 h-4" />
        </button>
        <button
          type="button"
          data-testid="speed-mult-btn"
          onclick={onCycleSpeed}
          class="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-mono-num font-bold text-slate-100 cursor-pointer"
          title="Playback speed"
        >
          {speedMultiplier}×
        </button>
      </div>

      <!-- Feature Toggles Cluster -->
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          data-testid="road-view-btn"
          onclick={onOpenRoadView}
          class="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 text-xs font-bold cursor-pointer"
          title="Open full Road Markings & Lane View"
        >
          <Route class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Road Markings</span>
          <span class="sm:hidden">Lanes</span>
        </button>

        <button
          type="button"
          data-testid="quiz-mode-btn"
          onclick={onToggleQuizMode}
          class={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
            quizMode
              ? 'bg-amber-400 border-amber-300 text-slate-950 shadow-sm'
              : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
          }`}
          title="Toggle interactive examiner quizzes at Port Union trap spots"
        >
          <GraduationCap class="w-3.5 h-3.5" />
          <span>Quiz</span>
          {#if quizMode}
            <span class="text-[10px] font-mono-num px-1 rounded bg-slate-950/15">
              {readinessPercent}%
            </span>
          {/if}
        </button>

        <button
          type="button"
          data-testid="voice-btn"
          onclick={onToggleVoice}
          aria-label={voiceEnabled ? 'Mute voice coach' : 'Enable voice coach'}
          title={voiceEnabled ? 'Voice Coach ON' : 'Voice Coach OFF'}
          class={`p-2 rounded-xl border cursor-pointer transition ${
            voiceEnabled
              ? 'bg-blue-500/25 border-blue-400/50 text-blue-200'
              : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
          }`}
        >
          {#if voiceEnabled}
            <Volume2 class="w-4 h-4" />
          {:else}
            <VolumeX class="w-4 h-4" />
          {/if}
        </button>

        <button
          type="button"
          data-testid="drawer-toggle-btn"
          onclick={onToggleDrawer}
          class={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
            drawerOpen
              ? 'bg-white text-slate-950 border-white'
              : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
          }`}
        >
          <ListChecks class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Steps ({route.checkpoints.length})</span>
        </button>
      </div>
    </div>
  </div>
</div>
