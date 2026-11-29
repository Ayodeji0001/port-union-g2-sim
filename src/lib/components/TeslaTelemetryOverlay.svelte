<script lang="ts">
  import { Bus, Car, Eye, Sparkles } from 'lucide-svelte'
  import type { ManeuverGuideId, MapTheme } from '$lib/domain/schema'
  import { selectBannerCheckpoint, type SimFrame } from '$lib/engine/simulation'
  import type { WorldSnapshot } from '$lib/engine/traffic'
  import type { DriveCameraStyle } from '$lib/three/worldEngine'

  interface Props {
    frame: SimFrame
    world: WorldSnapshot
    mapTheme: MapTheme
    cameraStyle: DriveCameraStyle
    onToggleCameraStyle: () => void
    onOpenManeuver: (id: ManeuverGuideId) => void
  }

  let { frame, world, mapTheme, cameraStyle, onToggleCameraStyle, onOpenManeuver }: Props = $props()

  const isDark = $derived(mapTheme === 'night')
  const leftOn = $derived(frame.signal === 'left' || frame.signal === 'hazard')
  const rightOn = $derived(frame.signal === 'right' || frame.signal === 'hazard')
  const activeCp = $derived(frame.activeCheckpoint)
  const bannerCp = $derived(selectBannerCheckpoint(frame))

  const whisperText = $derived(
    world.nearbyAlert
      ? world.nearbyAlert
      : frame.isDwelling || bannerCp.maneuverGuideId || frame.signal !== 'none'
        ? bannerCp.examinerChecks[0]
        : null,
  )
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
        <!-- Pulsing Tesla Green Turn Indicators + Rotating FSD Steering Wheel -->
        <div
          class={`flex items-center gap-1.5 px-2 py-1 rounded-full ${
            isDark ? 'bg-white/6' : 'bg-slate-900/5'
          }`}
        >
          <span
            class={`text-[12px] font-black leading-none transition ${
              leftOn
                ? 'text-emerald-500 animate-signal'
                : isDark
                  ? 'text-white/15'
                  : 'text-slate-900/15'
            }`}
          >
            ◀
          </span>
          <div
            class="w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-[0_0_0_3px_rgba(37,99,235,0.2)]"
            title="G2 Coach Active Steering"
          >
            <svg
              viewBox="0 0 24 24"
              class="w-4 h-4"
              style={`transform: rotate(${frame.wheelSteerDeg * 3.5}deg); transition: transform 160ms ease;`}
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.4" />
              <circle cx="12" cy="12" r="2.1" fill="currentColor" />
              <line x1="12" y1="14" x2="12" y2="21" stroke="currentColor" stroke-width="2.2" />
              <line x1="3.8" y1="10.5" x2="10" y2="11.5" stroke="currentColor" stroke-width="2.2" />
              <line x1="20.2" y1="10.5" x2="14" y2="11.5" stroke="currentColor" stroke-width="2.2" />
            </svg>
          </div>
          <span
            class={`text-[12px] font-black leading-none transition ${
              rightOn
                ? 'text-emerald-500 animate-signal'
                : isDark
                  ? 'text-white/15'
                  : 'text-slate-900/15'
            }`}
          >
            ▶
          </span>
        </div>

        <!-- Authentic Ontario Regulatory Speed Limit Sign -->
        <div
          data-testid="speed-limit-sign"
          class="w-11 sm:w-12 rounded-lg bg-white text-slate-950 border-[2px] border-slate-900 shadow-sm flex flex-col items-center justify-center py-1 px-0.5"
        >
          <span class="text-[6px] font-black tracking-tight leading-none">MAXIMUM</span>
          <span class="text-[18px] sm:text-[20px] font-black font-mono-num leading-none mt-0.5">
            {frame.speedLimitKmh}
          </span>
        </div>
      </div>

      <!-- Subtle Camera Angle Toggle (FSD Chase <-> Driver Seat POV) -->
      <button
        type="button"
        data-testid={cameraStyle === 'driver' ? 'view-chase-btn' : 'view-driver-btn'}
        onclick={onToggleCameraStyle}
        title={cameraStyle === 'driver' ? 'Switch to Tesla FSD 3D View' : 'Switch to Driver Seat POV'}
        class={`pointer-events-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold transition cursor-pointer backdrop-blur-md border ${
          isDark
            ? 'bg-slate-900/70 hover:bg-slate-800 text-slate-200 border-white/12'
            : 'bg-white/80 hover:bg-white text-slate-700 border-slate-900/10 shadow-xs'
        }`}
      >
        {#if cameraStyle === 'driver'}
          <Car class="w-3 h-3 text-blue-500" />
          <span>FSD View</span>
        {:else}
          <Eye class="w-3 h-3 text-blue-500" />
          <span>Driver POV</span>
        {/if}
      </button>
    </div>
  </div>

  <!-- Clean Single-Line Examiner / Traffic Alert Pill -->
  {#if whisperText}
    <div
      class={`pointer-events-auto self-start max-w-full px-3 py-1.5 rounded-full flex items-center gap-2 text-[11px] font-semibold backdrop-blur-md border ${
        world.nearbyAlert
          ? 'bg-red-600/92 text-white border-red-400/40 shadow-md'
          : isDark
            ? 'bg-slate-900/75 text-slate-100 border-white/12'
            : 'bg-white/85 text-slate-800 border-slate-900/10 shadow-xs'
      }`}
    >
      {#if world.nearbyAlert}
        <Bus class="w-3.5 h-3.5 shrink-0" />
      {:else}
        <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
      {/if}
      <span class="truncate">{whisperText}</span>
      {#if bannerCp.maneuverGuideId && !world.nearbyAlert}
        <button
          type="button"
          onclick={() => bannerCp.maneuverGuideId && onOpenManeuver(bannerCp.maneuverGuideId)}
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold shrink-0 cursor-pointer"
        >
          <Sparkles class="w-2.5 h-2.5" />
          Guide
        </button>
      {/if}
    </div>
  {/if}
</div>
