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
  import type { LaneSceneKind, ManeuverKind } from '$lib/domain/schema'
  import { formatDistance } from '$lib/engine/geo'
  import type { SimFrame } from '$lib/engine/simulation'

  interface Props {
    frame: SimFrame
    onOpenRoadView: () => void
  }

  let { frame, onOpenRoadView }: Props = $props()

  const bannerCp = $derived(
    frame.isDwelling
      ? frame.activeCheckpoint
      : frame.nextCheckpoint && frame.distanceToNextM < 130
        ? frame.nextCheckpoint
        : frame.activeCheckpoint,
  )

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
    readonly glyph: string
    readonly active: boolean
    readonly label?: string
  }

  function laneArrowsFor(scene: LaneSceneKind): readonly LaneArrow[] {
    switch (scene) {
      case 'arterial-right-lane':
        return [
          { glyph: '↑', active: false },
          { glyph: '↑', active: true, label: 'Keep Right' },
        ]
      case 'arterial-lane-change':
        return [
          { glyph: '↰↑', active: true },
          { glyph: '↑↱', active: true, label: 'M→S→B · Return Right' },
        ]
      case 'stop-right-turn':
        return [
          { glyph: '↑', active: false },
          { glyph: '↱', active: true, label: 'Stop Behind Bar → Right Lane' },
        ]
      case 'stop-left-turn':
        return [
          { glyph: '↰', active: true, label: 'Stop Behind Line → 90° Left' },
          { glyph: '↑', active: false },
        ]
      case 'left-turn-yield':
        return [
          { glyph: '↰', active: true, label: 'Yield · Keep Wheels Straight' },
          { glyph: '↑', active: false },
        ]
      case 'uphill-park':
        return [{ glyph: '↖ P', active: true, label: 'Uphill · Wheels Left + E-Brake' }]
      case 'parallel-park':
        return [{ glyph: '↩ P', active: true, label: '45° Reverse · Rear Window Look' }]
      case 'three-point-turn':
        return [{ glyph: '↶ ↷', active: true, label: 'K-Turn · 360° Check' }]
      case 'plaza-park':
      case 'plaza-exit':
        return [{ glyph: 'P', active: true, label: 'Plaza Bay · 15 km/h Max' }]
      default:
        return [{ glyph: '↑', active: true, label: 'Stay Right · 40 km/h' }]
    }
  }

  const ActiveIcon = $derived(iconFor(bannerCp.kind))
  const laneArrows = $derived(laneArrowsFor(frame.activeCheckpoint.laneScene))
  const laneHint = $derived(laneArrows.find((a) => a.label)?.label ?? frame.activeCheckpoint.laneGuidance)
</script>

<!-- Pure Google/Apple Maps Floating Turn Banner + Attached Compact Lane Guidance Capsule -->
<div class="pointer-events-none fixed top-0 inset-x-0 z-30 pt-safe px-3 sm:px-4">
  <div class="max-w-lg mx-auto flex flex-col items-center">
    <div
      data-testid="nav-banner"
      class="pointer-events-auto w-full rounded-[22px] nav-banner-glass text-white overflow-hidden"
    >
      <div class="flex items-center gap-3.5 px-4 py-3">
        <!-- Bold Turn Glyph + Countdown -->
        <div class="flex flex-col items-center justify-center min-w-[52px] shrink-0">
          <ActiveIcon class="w-8 h-8 text-white stroke-[2.4]" />
          {#if showCountdown}
            <span class="text-[12px] font-mono-num font-extrabold text-emerald-100 leading-none mt-1">
              {formatDistance(frame.distanceToNextM)}
            </span>
          {:else if frame.isDwelling}
            <span class="text-[10px] font-mono-num font-extrabold uppercase text-amber-300 leading-none mt-1">
              HOLD
            </span>
          {/if}
        </div>

        <!-- Crisp Street & Turn Instruction -->
        <div class="min-w-0 flex-1">
          <div class="text-[11px] font-semibold text-emerald-100/85 truncate tracking-tight">
            {bannerCp.street}
          </div>
          <h1 class="text-[15px] sm:text-[17px] font-extrabold tracking-tight leading-snug text-white line-clamp-2">
            {bannerCp.instruction}
          </h1>
        </div>
      </div>
    </div>

    <!-- Attached Apple/Google Maps Style Mini Lane Guidance Pill (Tap to open Full Road Markings Studio) -->
    <button
      type="button"
      data-testid="road-markings-pip"
      onclick={onOpenRoadView}
      class="pointer-events-auto -mt-1 inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-b-2xl rounded-t-md bg-emerald-950/92 hover:bg-emerald-950 text-white shadow-lg border-x border-b border-emerald-500/30 transition cursor-pointer group"
      title="Tap to open full Ontario Road Markings & Lane View"
    >
      <div class="flex items-center gap-1 pr-2 border-r border-white/15">
        {#each laneArrows as lane}
          <span
            class={`inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded text-[11px] font-extrabold font-mono-num ${
              lane.active ? 'bg-white text-emerald-950 shadow-xs' : 'text-white/35'
            }`}
          >
            {lane.glyph}
          </span>
        {/each}
      </div>
      <span class="text-[11px] font-semibold text-emerald-100/95 truncate max-w-[200px] sm:max-w-[270px]">
        {laneHint}
      </span>
      <span class="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-300 group-hover:text-white shrink-0">
        <Maximize2 class="w-3 h-3" />
      </span>
    </button>

    {#if frame.dwellLabel}
      <div
        data-testid="dwell-pill"
        class="pointer-events-auto mt-2 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400 text-slate-950 font-extrabold text-xs shadow-lg ring-2 ring-white/80"
      >
        <span class="w-2 h-2 rounded-full bg-red-600 animate-ping"></span>
        <span>{frame.dwellLabel}</span>
      </div>
    {/if}
  </div>
</div>
