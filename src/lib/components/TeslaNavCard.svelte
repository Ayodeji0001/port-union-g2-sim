<script lang="ts">
  import {
    ArrowLeftRight,
    ArrowUp,
    CornerUpLeft,
    CornerUpRight,
    Flag,
    Maximize2,
    OctagonAlert,
    ParkingSquare,
    RotateCcw,
  } from 'lucide-svelte'
  import type { LaneSceneKind, ManeuverKind, MapTheme } from '$lib/domain/schema'
  import { formatDistance } from '$lib/engine/geo'
  import { selectBannerCheckpoint, type SimFrame } from '$lib/engine/simulation'

  interface Props {
    frame: SimFrame
    mapTheme: MapTheme
    compact?: boolean
    onOpenRoadView: () => void
  }

  let { frame, mapTheme, compact = false, onOpenRoadView }: Props = $props()

  const isDark = $derived(mapTheme === 'night')
  const bannerCp = $derived(selectBannerCheckpoint(frame))
  const showCountdown = $derived(
    !frame.isDwelling && frame.nextCheckpoint !== null && bannerCp.id === frame.nextCheckpoint.id,
  )

  function iconFor(kind: ManeuverKind) {
    switch (kind) {
      case 'turn-right':
      case 'slight-right':
        return CornerUpRight
      case 'turn-left':
      case 'slight-left':
        return CornerUpLeft
      case 'stop-sign':
        return OctagonAlert
      case 'lane-change':
        return ArrowLeftRight
      case 'parallel-park':
      case 'uphill-park':
        return ParkingSquare
      case 'three-point-turn':
        return RotateCcw
      case 'arrive-park':
        return Flag
      default:
        return ArrowUp
    }
  }

  interface LaneArrow {
    readonly icon: 'straight' | 'right' | 'left' | 'park' | 'uturn'
    readonly active: boolean
    readonly label?: string
  }

  function laneArrowsFor(scene: LaneSceneKind): readonly LaneArrow[] {
    switch (scene) {
      case 'arterial-right-lane':
        return [
          { icon: 'straight', active: false },
          { icon: 'straight', active: true, label: 'Keep Right' },
        ]
      case 'arterial-lane-change':
        return [
          { icon: 'left', active: true },
          { icon: 'right', active: true, label: 'M·S·B · Return Right' },
        ]
      case 'stop-right-turn':
        return [
          { icon: 'straight', active: false },
          { icon: 'right', active: true, label: 'Stop Behind Bar · Right Lane' },
        ]
      case 'stop-left-turn':
        return [
          { icon: 'left', active: true, label: 'Stop Behind Line · 90° Left' },
          { icon: 'straight', active: false },
        ]
      case 'left-turn-yield':
        return [
          { icon: 'left', active: true, label: 'Yield · Keep Wheels Straight' },
          { icon: 'straight', active: false },
        ]
      case 'uphill-park':
        return [{ icon: 'park', active: true, label: 'Uphill · Wheels Left + E-Brake' }]
      case 'parallel-park':
        return [{ icon: 'park', active: true, label: '45° Reverse · Rear Window Look' }]
      case 'three-point-turn':
        return [{ icon: 'uturn', active: true, label: '180° K-Turn · 360° Check' }]
      case 'plaza-park':
      case 'plaza-exit':
        return [{ icon: 'park', active: true, label: 'Plaza Bay · 15 km/h Max' }]
      default:
        return [{ icon: 'straight', active: true, label: 'Stay Right · 40 km/h' }]
    }
  }

  const ActiveIcon = $derived(iconFor(bannerCp.kind))
  const laneArrows = $derived(laneArrowsFor(bannerCp.laneScene))
  const laneHint = $derived(laneArrows.find((a) => a.label)?.label ?? bannerCp.laneGuidance)
</script>

<!-- Unified Cartographic Navigation Turn-by-Turn Card + Vector Lane Guidance Strip -->
<div
  data-testid="nav-banner"
  class={`pointer-events-auto rounded-xl overflow-hidden backdrop-blur-xl transition-colors duration-200 ${
    compact ? 'w-[270px] sm:w-[320px] max-w-[calc(100vw-88px)]' : 'w-[252px] sm:w-[310px] max-w-[calc(100vw-72px)]'
  } ${
    isDark
      ? 'bg-[#161b23]/94 text-white border border-white/10 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.6)]'
      : 'bg-white/95 text-slate-900 border border-slate-900/10 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.14)]'
  }`}
>
  <div class="flex items-center gap-3 px-3.5 py-2.5">
    <div
      class={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
        bannerCp.kind === 'stop-sign'
          ? 'bg-red-500/14 text-red-500'
          : isDark
            ? 'bg-blue-500/18 text-blue-400'
            : 'bg-blue-600/10 text-blue-600'
      }`}
    >
      <ActiveIcon class="w-4.5 h-4.5 stroke-[2.2]" />
    </div>

    <div class="min-w-0 flex-1">
      <div class="flex items-baseline gap-2">
        {#if showCountdown}
          <span class="text-[14.5px] font-bold font-mono-num leading-none tracking-tight whitespace-nowrap shrink-0">
            {formatDistance(frame.distanceToNextM)}
          </span>
        {:else if frame.isDwelling}
          <span class="text-[10.5px] font-bold uppercase tracking-[0.06em] text-amber-500 leading-none whitespace-nowrap shrink-0">
            HOLD
          </span>
        {/if}
        <span
          class={`text-[10.5px] font-semibold truncate ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {bannerCp.street}
        </span>
      </div>
      <h1 class="text-[13px] sm:text-[13.5px] font-bold tracking-tight leading-snug line-clamp-2 mt-0.5">
        {bannerCp.instruction}
      </h1>
    </div>
  </div>

  <!-- Attached Vector Lane Guidance Strip (Tap for Ontario Road Markings Studio) -->
  <button
    type="button"
    data-testid="road-markings-pip"
    onclick={onOpenRoadView}
    title="Tap to open Ontario Road Markings & Lane Studio"
    class={`w-full flex items-center justify-between gap-2 px-3.5 py-2 border-t text-left transition cursor-pointer group ${
      isDark
        ? 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8 text-slate-200'
        : 'bg-slate-900/[0.03] hover:bg-slate-900/[0.06] border-slate-900/6 text-slate-700'
    }`}
  >
    <div class="flex items-center gap-2 min-w-0">
      <div class="flex items-center gap-1 shrink-0">
        {#each laneArrows as lane}
          <span
            class={`inline-flex items-center justify-center w-5 h-5 rounded-md ${
              lane.active
                ? 'bg-blue-600 text-white shadow-xs'
                : isDark
                  ? 'bg-white/6 text-white/30'
                  : 'bg-slate-900/6 text-slate-900/30'
            }`}
          >
            {#if lane.icon === 'right'}
              <CornerUpRight class="w-3 h-3 stroke-[2.4]" />
            {:else if lane.icon === 'left'}
              <CornerUpLeft class="w-3 h-3 stroke-[2.4]" />
            {:else if lane.icon === 'park'}
              <ParkingSquare class="w-3 h-3 stroke-[2.2]" />
            {:else if lane.icon === 'uturn'}
              <RotateCcw class="w-3 h-3 stroke-[2.2]" />
            {:else}
              <ArrowUp class="w-3 h-3 stroke-[2.4]" />
            {/if}
          </span>
        {/each}
      </div>
      <span class="text-[11px] font-semibold truncate">{laneHint}</span>
    </div>
    <Maximize2
      class={`w-3 h-3 shrink-0 transition ${
        isDark ? 'text-slate-400 group-hover:text-white' : 'text-slate-400 group-hover:text-slate-900'
      }`}
    />
  </button>

  {#if frame.dwellLabel}
    <div
      data-testid="dwell-pill"
      class="flex items-center gap-2 px-3.5 py-1.5 bg-amber-400 text-slate-950 font-bold text-[11px]"
    >
      <span class="w-2 h-2 rounded-full bg-red-600 animate-ping shrink-0"></span>
      <span class="truncate">{frame.dwellLabel}</span>
    </div>
  {/if}
</div>
