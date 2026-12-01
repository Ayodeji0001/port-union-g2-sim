<script lang="ts">
  import {
    AlertTriangle,
    Bike,
    BookOpen,
    Bus,
    Car,
    ChevronLeft,
    ChevronRight,
    Eye,
    Gauge,
    Mountain,
    OctagonAlert,
    ParkingCircle,
  } from 'lucide-svelte'
  import type { G2Route, ManeuverGuideId, MapTheme } from '$lib/domain/schema'
  import { evaluateScenarioCue, type ScenarioCue } from '$lib/engine/scenarioCoach'
  import { selectBannerCheckpoint, type SimFrame } from '$lib/engine/simulation'
  import type { WorldSnapshot } from '$lib/engine/traffic'
  import type { DriveCameraStyle } from '$lib/three/worldEngine'

  interface Props {
    route: G2Route
    frame: SimFrame
    world: WorldSnapshot
    mapTheme: MapTheme
    cameraStyle: DriveCameraStyle
    onToggleCameraStyle: () => void
    onOpenManeuver: (id: ManeuverGuideId) => void
  }

  let { route, frame, world, mapTheme, cameraStyle, onToggleCameraStyle, onOpenManeuver }: Props =
    $props()

  const isDark = $derived(mapTheme === 'night')
  const leftOn = $derived(frame.signal === 'left' || frame.signal === 'hazard')
  const rightOn = $derived(frame.signal === 'right' || frame.signal === 'hazard')
  const activeCp = $derived(frame.activeCheckpoint)
  const bannerCp = $derived(selectBannerCheckpoint(frame))
  const scenario: ScenarioCue | null = $derived(evaluateScenarioCue(route, frame, world))

  function badgeClass(cue: ScenarioCue): string {
    if (cue.tone === 'danger') return 'bg-red-600 text-white'
    if (cue.tone === 'warning') return 'bg-amber-400 text-slate-950'
    if (cue.tone === 'success') return 'bg-emerald-600 text-white'
    return 'bg-blue-600 text-white'
  }
</script>

<!-- Integrated Tesla v12 Driving Visualization Telemetry Header (Top of FSD Pane) -->
<div class="pointer-events-none absolute inset-x-0 top-0 z-20 p-2.5 sm:p-4 flex flex-col gap-1.5 sm:gap-2">
  <div class="flex items-start justify-between gap-2">
    <!-- Left: Horizontal P R N D + Large SF Speedometer + Street -->
    <div class="flex flex-col">
      <div
        class={`flex items-center gap-2 text-[10.5px] sm:text-[11px] font-extrabold tracking-widest mb-0.5 ${
          isDark ? 'text-white/28' : 'text-slate-900/35'
        }`}
      >
        {#each ['P', 'R', 'N', 'D'] as g}
          <span
            class={frame.gear === g
              ? isDark
                ? 'text-white'
                : 'text-slate-950'
              : ''}
          >
            {g}
          </span>
        {/each}
      </div>

      <div class="flex items-baseline gap-1.5">
        <span
          data-testid="live-speed"
          class={`text-[38px] sm:text-[52px] font-semibold font-mono-num leading-[0.94] tracking-tight ${
            isDark ? 'text-white' : 'text-slate-950'
          }`}
        >
          {frame.speedKmh}
        </span>
        <span
          class={`text-[10px] font-bold uppercase tracking-wider ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          km/h
        </span>
      </div>

      <div
        class={`text-[10.5px] font-semibold truncate max-w-[170px] sm:max-w-[230px] mt-0.5 ${
          isDark ? 'text-slate-400' : 'text-slate-500'
        }`}
      >
        {activeCp.street}
      </div>
    </div>

    <!-- Right: Turn Signal Arrows + Live Rotating Tesla FSD Steering Wheel + Ontario Speed Limit Sign + POV Toggle -->
    <div class="flex flex-col items-end gap-2">
      <div class="flex items-center gap-2">
        <!-- Pulsing Cartographic Turn Indicators + Rotating FSD Steering Wheel -->
        <div
          class={`flex items-center gap-1 px-2 py-1 rounded-xl border backdrop-blur-xl ${
            isDark
              ? 'bg-[#161b23]/88 border-white/10'
              : 'bg-white/90 border-slate-900/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.12)]'
          }`}
        >
          <span
            class={`flex items-center justify-center transition ${
              leftOn
                ? 'text-emerald-500 animate-signal'
                : isDark
                  ? 'text-white/20'
                  : 'text-slate-900/20'
            }`}
          >
            <ChevronLeft class="w-4 h-4 stroke-[2.6]" />
          </span>
          <div
            class="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs"
            title="G2 Coach Active Steering"
          >
            <svg
              viewBox="0 0 24 24"
              class="w-4 h-4"
              style={`transform: rotate(${frame.wheelSteerDeg * 3.5}deg); transition: transform 160ms ease;`}
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2" />
              <circle cx="12" cy="12" r="2" fill="currentColor" />
              <line x1="12" y1="14" x2="12" y2="21" stroke="currentColor" stroke-width="2" />
              <line x1="3.8" y1="10.5" x2="10" y2="11.5" stroke="currentColor" stroke-width="2" />
              <line x1="20.2" y1="10.5" x2="14" y2="11.5" stroke="currentColor" stroke-width="2" />
            </svg>
          </div>
          <span
            class={`flex items-center justify-center transition ${
              rightOn
                ? 'text-emerald-500 animate-signal'
                : isDark
                  ? 'text-white/20'
                  : 'text-slate-900/20'
            }`}
          >
            <ChevronRight class="w-4 h-4 stroke-[2.6]" />
          </span>
        </div>

        <!-- Authentic Ontario Regulatory Speed Limit Sign -->
        <div
          data-testid="speed-limit-sign"
          class="w-11 sm:w-12 rounded-xl bg-white text-slate-950 border-[2px] border-slate-900 shadow-sm flex flex-col items-center justify-center py-1 px-0.5"
        >
          <span class="text-[6px] font-black tracking-[0.04em] leading-none">MAXIMUM</span>
          <span class="text-[18px] sm:text-[20px] font-black font-mono-num leading-none mt-0.5">
            {frame.speedLimitKmh}
          </span>
        </div>
      </div>

      <!-- Subtle Camera Angle Toggle (FSD Chase <-> Driver Seat POV) — Unified Map Control Chrome -->
      <button
        type="button"
        data-testid={cameraStyle === 'driver' ? 'view-chase-btn' : 'view-driver-btn'}
        onclick={onToggleCameraStyle}
        title={cameraStyle === 'driver' ? 'Switch to Tesla FSD 3D View' : 'Switch to Driver Seat POV'}
        class={`pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[10.5px] font-semibold tracking-tight transition cursor-pointer backdrop-blur-xl border ${
          isDark
            ? 'bg-[#161b23]/92 hover:bg-[#1f2632] text-slate-200 border-white/10 shadow-md'
            : 'bg-white/94 hover:bg-white text-slate-700 border-slate-900/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.14)]'
        }`}
      >
        {#if cameraStyle === 'driver'}
          <Car class="w-3.5 h-3.5 text-blue-600" />
          <span>FSD View</span>
        {:else}
          <Eye class="w-3.5 h-3.5 text-blue-600" />
          <span>Driver POV</span>
        {/if}
      </button>
    </div>
  </div>

  <!-- Live Ontario Sign, Signal & Hazard "What To Do" Scenario Coach Card (Unified Map Card Chrome) -->
  {#if scenario}
    <div
      data-testid="scenario-coach-card"
      class={`pointer-events-auto self-start max-w-[min(100%,460px)] px-2.5 py-2 rounded-xl flex items-center gap-2.5 backdrop-blur-xl border transition-colors ${
        scenario.tone === 'danger'
          ? isDark
            ? 'bg-[#1c1519]/94 text-red-50 border-red-400/35 shadow-lg'
            : 'bg-white/95 text-slate-900 border-red-500/35 shadow-[0_6px_20px_-6px_rgba(15,23,42,0.16)]'
          : scenario.tone === 'warning'
            ? isDark
              ? 'bg-[#1c1914]/94 text-amber-50 border-amber-400/35 shadow-lg'
              : 'bg-white/95 text-slate-900 border-amber-500/40 shadow-[0_6px_20px_-6px_rgba(15,23,42,0.16)]'
            : isDark
              ? 'bg-[#161b23]/94 text-slate-100 border-white/10 shadow-lg'
              : 'bg-white/95 text-slate-900 border-slate-900/10 shadow-[0_6px_20px_-6px_rgba(15,23,42,0.14)]'
      }`}
    >
      <span
        data-testid="scenario-sign-badge"
        class={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[9.5px] font-bold uppercase tracking-[0.05em] shrink-0 ${badgeClass(scenario)}`}
      >
        {#if scenario.icon === 'bus'}
          <Bus class="w-3 h-3 shrink-0" />
        {:else if scenario.icon === 'cyclist'}
          <Bike class="w-3 h-3 shrink-0" />
        {:else if scenario.icon === 'stop' || scenario.icon === 'all-way'}
          <OctagonAlert class="w-3 h-3 shrink-0" />
        {:else if scenario.icon === 'hill'}
          <Mountain class="w-3 h-3 shrink-0" />
        {:else if scenario.icon === 'speed-drop'}
          <Gauge class="w-3 h-3 shrink-0" />
        {:else if scenario.icon === 'park'}
          <ParkingCircle class="w-3 h-3 shrink-0" />
        {:else if scenario.icon === 'signal'}
          <svg viewBox="0 0 12 16" class="w-2.5 h-3.5 shrink-0" aria-hidden="true">
            <rect x="2" y="1" width="8" height="14" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.5" />
            <circle cx="6" cy="4.3" r="1.3" fill="currentColor" />
            <circle cx="6" cy="8" r="1.3" fill="currentColor" />
            <circle cx="6" cy="11.7" r="1.3" fill="currentColor" />
          </svg>
        {:else}
          <AlertTriangle class="w-3 h-3 shrink-0" />
        {/if}
        <span>{scenario.signLabel}</span>
      </span>

      <div class="min-w-0 flex-1 leading-tight">
        <div class="text-[11.5px] font-bold tracking-tight truncate">{scenario.headline}</div>
        <div
          class={`text-[10.5px] truncate mt-0.5 ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {scenario.action}
        </div>
      </div>

      {#if bannerCp.maneuverGuideId && scenario.tone !== 'danger'}
        <button
          type="button"
          onclick={() => bannerCp.maneuverGuideId && onOpenManeuver(bannerCp.maneuverGuideId)}
          class={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold shrink-0 cursor-pointer border transition ${
            isDark
              ? 'bg-white/8 hover:bg-white/14 text-slate-100 border-white/10'
              : 'bg-slate-900/5 hover:bg-slate-900/10 text-slate-800 border-slate-900/10'
          }`}
        >
          <BookOpen class="w-3 h-3 text-blue-600" />
          Guide
        </button>
      {/if}
    </div>
  {/if}
</div>
