<script lang="ts">
  import { ArrowLeft, ArrowRight, CheckCircle2, Compass, Eye, LocateFixed, Sparkles } from 'lucide-svelte'
  import type { CameraMode, ManeuverGuideId } from '$lib/domain/schema'
  import type { SimFrame } from '$lib/engine/simulation'

  interface Props {
    frame: SimFrame
    cameraMode: CameraMode
    cameraLocked: boolean
    onCycleCamera: () => void
    onRecenter: () => void
    onOpenManeuver: (id: ManeuverGuideId) => void
  }

  let { frame, cameraMode, cameraLocked, onCycleCamera, onRecenter, onOpenManeuver }: Props =
    $props()

  const activeCp = $derived(frame.activeCheckpoint)
  const leftOn = $derived(frame.signal === 'left' || frame.signal === 'hazard')
  const rightOn = $derived(frame.signal === 'right' || frame.signal === 'hazard')
</script>

<!-- Left Floating Speed, Ontario Sign & Signal Cluster -->
<div class="pointer-events-none fixed left-2.5 sm:left-4 bottom-36 sm:bottom-24 z-20 flex flex-col gap-2 items-start">
  <!-- Authentic Ontario Speed Sign + Live Speedometer -->
  <div class="pointer-events-auto flex items-stretch gap-2">
    <!-- Ontario MAXIMUM Sign -->
    <div
      data-testid="speed-limit-sign"
      class="w-14 sm:w-16 rounded-xl bg-white text-slate-950 border-[2.5px] border-slate-900 shadow-lg flex flex-col items-center justify-center py-1.5 px-1"
    >
      <span class="text-[8px] sm:text-[9px] font-extrabold tracking-tight leading-none">MAXIMUM</span>
      <span class="text-xl sm:text-2xl font-black font-mono-num leading-tight">
        {frame.speedLimitKmh}
      </span>
      <span class="text-[8px] font-bold text-slate-600 leading-none">km/h</span>
    </div>

    <!-- Live Ideal Speedometer + Gear + Signals -->
    <div class="rounded-xl bg-slate-900/92 backdrop-blur-md text-white border border-slate-700/80 shadow-lg px-3 py-1.5 flex flex-col justify-between min-w-[104px]">
      <div class="flex items-center justify-between gap-2">
        <ArrowLeft
          class={`w-4 h-4 transition ${leftOn ? 'text-amber-400 animate-signal' : 'text-slate-600'}`}
        />
        <span
          class={`text-[10px] font-mono-num font-extrabold px-1.5 py-0.5 rounded ${
            frame.gear === 'P'
              ? 'bg-emerald-500/25 text-emerald-300'
              : frame.gear === 'R'
                ? 'bg-amber-500/25 text-amber-300'
                : 'bg-slate-800 text-slate-300'
          }`}
        >
          {frame.gear}
        </span>
        <ArrowRight
          class={`w-4 h-4 transition ${rightOn ? 'text-amber-400 animate-signal' : 'text-slate-600'}`}
        />
      </div>
      <div class="flex items-baseline justify-center gap-1 mt-0.5">
        <span
          data-testid="live-speed"
          class={`text-2xl sm:text-3xl font-black font-mono-num leading-none ${
            frame.isBraking ? 'text-amber-300' : 'text-white'
          }`}
        >
          {frame.speedKmh}
        </span>
        <span class="text-[10px] text-slate-400 font-semibold">km/h</span>
      </div>
    </div>
  </div>

  <!-- Live Examiner Checklist Card (Desktop + expandable feel) -->
  <div class="hidden md:block pointer-events-auto w-72 rounded-2xl bg-slate-900/90 backdrop-blur-md text-white border border-slate-700/80 shadow-xl p-3">
    <div class="flex items-center justify-between gap-2 mb-1.5">
      <span class="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
        <Eye class="w-3.5 h-3.5" />
        Examiner Watching Now
      </span>
      {#if activeCp.maneuverGuideId}
        <button
          type="button"
          onclick={() => activeCp.maneuverGuideId && onOpenManeuver(activeCp.maneuverGuideId)}
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold cursor-pointer hover:bg-amber-300"
        >
          <Sparkles class="w-3 h-3" />
          Step-by-Step
        </button>
      {/if}
    </div>
    <ul class="space-y-1">
      {#each activeCp.examinerChecks as check}
        <li class="flex items-start gap-1.5 text-[11.5px] leading-snug text-slate-200">
          <CheckCircle2 class="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
          <span>{check}</span>
        </li>
      {/each}
    </ul>
  </div>

  <!-- Camera Mode & Re-center Controls -->
  <div class="pointer-events-auto flex items-center gap-1.5">
    <button
      type="button"
      data-testid="camera-mode-btn"
      onclick={onCycleCamera}
      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 text-slate-900 border border-slate-200 shadow-md text-xs font-bold hover:bg-slate-50 cursor-pointer"
    >
      <Compass class="w-3.5 h-3.5 text-blue-600" />
      <span>
        {cameraMode === '3d-nav' ? '3D Nav' : cameraMode === '2d-follow' ? '2D Follow' : 'Overview'}
      </span>
    </button>

    {#if !cameraLocked}
      <button
        type="button"
        data-testid="recenter-btn"
        onclick={onRecenter}
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-600 text-white shadow-md text-xs font-bold hover:bg-blue-500 cursor-pointer"
      >
        <LocateFixed class="w-3.5 h-3.5" />
        <span>Re-center</span>
      </button>
    {/if}
  </div>
</div>
