<script lang="ts">
  import {
    ArrowLeftRight,
    ArrowUp,
    CornerUpLeft,
    CornerUpRight,
    Flag,
    Layers,
    Moon,
    OctagonAlert,
    ParkingSquare,
    RotateCcw,
    Satellite,
    Sun,
  } from 'lucide-svelte'
  import type { G2Route, ManeuverKind, MapTheme } from '$lib/domain/schema'
  import { formatDistance } from '$lib/engine/geo'
  import type { SimFrame } from '$lib/engine/simulation'

  interface Props {
    routes: readonly G2Route[]
    activeRouteId: string
    frame: SimFrame
    mapTheme: MapTheme
    onSelectRoute: (routeId: string) => void
    onChangeTheme: (theme: MapTheme) => void
  }

  let { routes, activeRouteId, frame, mapTheme, onSelectRoute, onChangeTheme }: Props = $props()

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

  const ActiveIcon = $derived(iconFor(bannerCp.kind))
</script>

<div class="pointer-events-none fixed top-0 inset-x-0 z-30 pt-safe px-2.5 sm:px-4">
  <div class="max-w-3xl mx-auto flex flex-col gap-2">
    <!-- Main Google Maps Navigation Banner -->
    <div
      data-testid="nav-banner"
      class="pointer-events-auto rounded-2xl bg-emerald-800/95 backdrop-blur-md text-white shadow-xl border border-emerald-600/50 overflow-hidden"
    >
      <div class="flex items-center gap-3 px-3.5 py-2.5 sm:px-4 sm:py-3">
        <div class="flex flex-col items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-emerald-950/55 border border-emerald-500/35 shrink-0">
          <ActiveIcon class="w-6 h-6 sm:w-7 sm:h-7 text-white" />
          {#if showCountdown}
            <span class="text-[10px] font-mono-num font-bold text-emerald-200 leading-none mt-0.5">
              {formatDistance(frame.distanceToNextM)}
            </span>
          {/if}
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-200">
              {frame.isDwelling ? 'Hold & Verify' : showCountdown ? 'Upcoming' : 'Active Step'}
            </span>
            <span class="text-xs text-emerald-100/90 truncate">{bannerCp.street}</span>
          </div>
          <h1 class="text-sm sm:text-lg font-extrabold tracking-tight leading-snug truncate mt-0.5">
            {bannerCp.instruction}
          </h1>
          <p class="text-[11px] sm:text-xs text-emerald-100/90 truncate">
            {bannerCp.laneGuidance}
          </p>
        </div>
      </div>

      <!-- Compact Sub-Bar: Route Switcher + Map Layer (Day / Satellite Markings / Night) -->
      <div class="flex items-center justify-between gap-2 px-3 py-1.5 bg-emerald-950/75 border-t border-emerald-700/40 text-[11px] overflow-x-auto">
        <div class="flex items-center gap-1 shrink-0">
          {#each routes as r}
            <button
              type="button"
              data-testid={`route-tab-${r.id}`}
              onclick={() => onSelectRoute(r.id)}
              class={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                r.id === activeRouteId
                  ? 'bg-white text-emerald-950 shadow-sm'
                  : 'text-emerald-100/80 hover:bg-emerald-800/70'
              }`}
            >
              {r.badge}
            </button>
          {/each}
        </div>

        <div class="flex items-center gap-1 shrink-0" role="group" aria-label="Map layer mode">
          <button
            type="button"
            data-testid="theme-day"
            onclick={() => onChangeTheme('day')}
            class={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold transition cursor-pointer ${
              mapTheme === 'day' ? 'bg-white text-slate-900' : 'text-emerald-100/80 hover:bg-emerald-800/70'
            }`}
          >
            <Sun class="w-3 h-3" />
            <span>Map</span>
          </button>
          <button
            type="button"
            data-testid="theme-satellite"
            onclick={() => onChangeTheme('satellite')}
            class={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold transition cursor-pointer ${
              mapTheme === 'satellite'
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : 'text-emerald-100/80 hover:bg-emerald-800/70'
            }`}
            title="High-resolution satellite imagery showing real Port Union road markings"
          >
            <Satellite class="w-3 h-3" />
            <span>Real Markings</span>
          </button>
          <button
            type="button"
            data-testid="theme-night"
            onclick={() => onChangeTheme('night')}
            class={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold transition cursor-pointer ${
              mapTheme === 'night' ? 'bg-slate-900 text-white border border-slate-600' : 'text-emerald-100/80 hover:bg-emerald-800/70'
            }`}
          >
            <Moon class="w-3 h-3" />
            <span class="hidden sm:inline">Night</span>
          </button>
        </div>
      </div>
    </div>

    {#if frame.dwellLabel}
      <div
        data-testid="dwell-pill"
        class="pointer-events-auto self-center inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-400 text-slate-950 font-bold text-xs shadow-lg border border-amber-200"
      >
        <Layers class="w-3.5 h-3.5" />
        <span>{frame.dwellLabel}</span>
      </div>
    {/if}
  </div>
</div>
