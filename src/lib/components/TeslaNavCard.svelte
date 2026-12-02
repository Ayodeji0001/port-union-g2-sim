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

<!-- Quiet Minimalist Turn-by-Turn Card + Hairline Lane Guidance Strip -->
<div
  data-testid="nav-banner"
  class={`pointer-events-auto rounded-2xl overflow-hidden backdrop-blur-2xl transition-colors duration-200 border ${
    compact
      ? 'w-[276px] sm:w-[320px] max-w-[calc(100vw-88px)]'
      : 'w-[258px] sm:w-[312px] max-w-[calc(100vw-72px)]'
  } ${
    isDark
      ? 'bg-[#111113]/86 text-white border-white/[0.08] shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)]'
      : 'bg-white/88 text-neutral-950 border-black/[0.08] shadow-[0_10px_28px_-12px_rgba(0,0,0,0.14)]'
  }`}
>
  <div class="flex items-start gap-3 px-4 py-3">
    <div
      class={`mt-0.5 flex items-center justify-center shrink-0 ${
        bannerCp.kind === 'stop-sign'
          ? 'text-red-500'
          : isDark
            ? 'text-white/85'
            : 'text-neutral-900'
      }`}
    >
      <ActiveIcon class="w-5 h-5 stroke-[1.75]" />
    </div>

    <div class="min-w-0 flex-1">
      <div class="flex items-baseline gap-2">
        {#if showCountdown}
          <span class="text-[15px] font-medium font-mono-num leading-none tracking-tight whitespace-nowrap shrink-0">
            {formatDistance(frame.distanceToNextM)}
          </span>
        {:else if frame.isDwelling}
          <span class="text-[11px] font-medium tracking-[0.06em] uppercase text-amber-500 leading-none whitespace-nowrap shrink-0">
            Hold
          </span>
        {/if}
        <span
          class={`text-[12px] font-normal truncate ${
            isDark ? 'text-white/50' : 'text-neutral-500'
          }`}
        >
          {bannerCp.street}
        </span>
      </div>
      <h1 class="text-[14px] font-medium tracking-[-0.015em] leading-snug line-clamp-2 mt-1">
        {bannerCp.instruction}
      </h1>
    </div>
  </div>

  <!-- Minimal Hairline Lane Guidance Trigger (Tap for Ontario Road Markings Studio) -->
  <button
    type="button"
    data-testid="road-markings-pip"
    onclick={onOpenRoadView}
    title="Open Ontario Road Markings & Lane Studio"
    class={`w-full flex items-center justify-between gap-2.5 px-4 py-2.5 border-t text-left transition cursor-pointer group ${
      isDark
        ? 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.07] text-white/75'
        : 'bg-black/[0.018] hover:bg-black/[0.04] border-black/[0.06] text-neutral-600'
    }`}
  >
    <div class="flex items-center gap-2 min-w-0">
      <div class="flex items-center gap-1 shrink-0">
        {#each laneArrows as lane}
          <span
            class={`inline-flex items-center justify-center ${
              lane.active
                ? isDark
                  ? 'text-white'
                  : 'text-neutral-950'
                : isDark
                  ? 'text-white/22'
                  : 'text-neutral-950/22'
            }`}
          >
            {#if lane.icon === 'right'}
              <CornerUpRight class="w-3.5 h-3.5 stroke-[1.9]" />
            {:else if lane.icon === 'left'}
              <CornerUpLeft class="w-3.5 h-3.5 stroke-[1.9]" />
            {:else if lane.icon === 'park'}
              <ParkingSquare class="w-3.5 h-3.5 stroke-[1.8]" />
            {:else if lane.icon === 'uturn'}
              <RotateCcw class="w-3.5 h-3.5 stroke-[1.8]" />
            {:else}
              <ArrowUp class="w-3.5 h-3.5 stroke-[1.9]" />
            {/if}
          </span>
        {/each}
      </div>
      <span class="text-[12px] font-normal truncate">{laneHint}</span>
    </div>
    <Maximize2
      class={`w-3 h-3 shrink-0 transition opacity-45 group-hover:opacity-100`}
    />
  </button>

  {#if frame.dwellLabel}
    <div
      data-testid="dwell-pill"
      class={`flex items-center gap-2 px-4 py-2 border-t text-[12px] font-medium ${
        isDark
          ? 'bg-amber-500/12 border-amber-500/20 text-amber-300'
          : 'bg-amber-50 border-amber-500/20 text-amber-900'
      }`}
    >
      <span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping shrink-0"></span>
      <span class="truncate">{frame.dwellLabel}</span>
    </div>
  {/if}
</div>
