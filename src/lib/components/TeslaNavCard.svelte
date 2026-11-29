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
  const laneArrows = $derived(laneArrowsFor(bannerCp.laneScene))
  const laneHint = $derived(laneArrows.find((a) => a.label)?.label ?? bannerCp.laneGuidance)
</script>

<!-- Authentic Tesla Navigation Turn-by-Turn Card + Integrated Lane Guidance Strip -->
<div
  data-testid="nav-banner"
  class={`pointer-events-auto rounded-2xl overflow-hidden backdrop-blur-xl transition-colors duration-200 ${
    compact ? 'w-[270px] sm:w-[320px] max-w-[calc(100vw-88px)]' : 'w-[252px] sm:w-[310px] max-w-[calc(100vw-72px)]'
  } ${
    isDark
      ? 'bg-[#1a1f27]/94 text-white border border-white/10 shadow-[0_14px_34px_-8px_rgba(0,0,0,0.6)]'
      : 'bg-white/95 text-slate-900 border border-slate-900/10 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.16)]'
  }`}
>
  <div class="flex items-center gap-3 px-3.5 py-2.5">
    <div
      class={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
        bannerCp.kind === 'stop-sign'
          ? 'bg-red-500/15 text-red-500'
          : isDark
            ? 'bg-blue-500/20 text-blue-400'
            : 'bg-blue-600/12 text-blue-600'
      }`}
    >
      <ActiveIcon class="w-5 h-5 stroke-[2.5]" />
    </div>

    <div class="min-w-0 flex-1">
      <div class="flex items-baseline gap-2">
        {#if showCountdown}
          <span class="text-[15px] font-extrabold font-mono-num leading-none tracking-tight whitespace-nowrap shrink-0">
            {formatDistance(frame.distanceToNextM)}
          </span>
        {:else if frame.isDwelling}
          <span class="text-[11px] font-extrabold uppercase tracking-wider text-amber-500 leading-none whitespace-nowrap shrink-0">
            HOLD
          </span>
        {/if}
        <span
          class={`text-[11px] font-semibold truncate ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {bannerCp.street}
        </span>
      </div>
      <h1 class="text-[13px] sm:text-[14px] font-bold tracking-tight leading-snug line-clamp-2 mt-0.5">
        {bannerCp.instruction}
      </h1>
    </div>
  </div>

  <!-- Attached Tesla Lane Guidance Strip (Tap for Ontario Road Markings Studio) -->
  <button
    type="button"
    data-testid="road-markings-pip"
    onclick={onOpenRoadView}
    title="Tap to open Ontario Road Markings & Lane Studio"
    class={`w-full flex items-center justify-between gap-2 px-3.5 py-2 border-t text-left transition cursor-pointer group ${
      isDark
        ? 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8 text-slate-200'
        : 'bg-slate-900/[0.035] hover:bg-slate-900/[0.06] border-slate-900/6 text-slate-700'
    }`}
  >
    <div class="flex items-center gap-2 min-w-0">
      <div class="flex items-center gap-1 shrink-0">
        {#each laneArrows as lane}
          <span
            class={`inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded text-[10.5px] font-extrabold font-mono-num ${
              lane.active
                ? 'bg-blue-600 text-white shadow-xs'
                : isDark
                  ? 'text-white/30'
                  : 'text-slate-900/30'
            }`}
          >
            {lane.glyph}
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
      class="flex items-center gap-2 px-3.5 py-1.5 bg-amber-400 text-slate-950 font-extrabold text-[11px]"
    >
      <span class="w-2 h-2 rounded-full bg-red-600 animate-ping shrink-0"></span>
      <span class="truncate">{frame.dwellLabel}</span>
    </div>
  {/if}
</div>
