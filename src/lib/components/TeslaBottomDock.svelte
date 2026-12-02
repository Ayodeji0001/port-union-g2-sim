<script lang="ts">
  import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/svelte/popover'
  import {
    SegmentedControl,
    SegmentedControlIndicator,
    SegmentedControlItem,
  } from '@ui-sdk/svelte/segmented-control'
  import {
    Slider,
    SliderControl,
    SliderIndicator,
    SliderThumb,
    SliderTrack,
  } from '@ui-sdk/svelte/slider'
  import { Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger } from '@ui-sdk/svelte/tooltip'
  import {
    Car,
    Columns2,
    Gauge,
    GraduationCap,
    ListChecks,
    Map as MapIcon,
    Moon,
    Pause,
    Play,
    Search,
    SkipBack,
    SkipForward,
    SlidersHorizontal,
    Sun,
    Volume2,
    VolumeX,
  } from 'lucide-svelte'
  import type { CockpitLayout, G2Route, MapTheme } from '$lib/domain/schema'
  import { formatDistance } from '$lib/engine/geo'
  import type { SimFrame } from '$lib/engine/simulation'
  import type { PlayerVehicleId } from '$lib/three/worldEngine'

  interface Props {
    route: G2Route
    frame: SimFrame
    layoutMode: CockpitLayout
    mapTheme: MapTheme
    playerVehicle: PlayerVehicleId
    isPlaying: boolean
    speedMultiplier: number
    quizMode: boolean
    readinessPercent: number
    voiceEnabled: boolean
    drawerOpen: boolean
    onTogglePlay: () => void
    onPrevCheckpoint: () => void
    onNextCheckpoint: () => void
    onCycleSpeed: () => void
    onSeek: (distanceM: number) => void
    onChangeLayout: (mode: CockpitLayout) => void
    onCycleVehicle: () => void
    onToggleDarkMode: () => void
    onToggleVoice: () => void
    onToggleQuizMode: () => void
    onToggleDrawer: () => void
    onOpenCommandPalette: () => void
  }

  let {
    route,
    frame,
    layoutMode,
    mapTheme,
    playerVehicle,
    isPlaying,
    speedMultiplier,
    quizMode,
    readinessPercent,
    voiceEnabled,
    drawerOpen,
    onTogglePlay,
    onPrevCheckpoint,
    onNextCheckpoint,
    onCycleSpeed,
    onSeek,
    onChangeLayout,
    onCycleVehicle,
    onToggleDarkMode,
    onToggleVoice,
    onToggleQuizMode,
    onToggleDrawer,
    onOpenCommandPalette,
  }: Props = $props()

  let controlsOpen = $state(false)

  const isDark = $derived(mapTheme === 'night')
  const maxDistanceM = $derived(Math.max(1, Math.round(frame.totalDistanceM)))
  const currentDistanceM = $derived(Math.min(maxDistanceM, Math.max(0, Math.round(frame.distanceM))))
  const hasActiveStudyMode = $derived(quizMode || voiceEnabled || speedMultiplier !== 1)

  const tooltipClass = $derived(
    `z-50 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-normal border shadow-lg backdrop-blur-2xl pointer-events-none ${
      isDark
        ? 'bg-[#18181b]/95 text-white border-white/[0.08]'
        : 'bg-neutral-950/95 text-white border-black/10'
    }`,
  )
  const shortcutChipClass =
    'px-1 py-0.5 rounded bg-white/12 text-[10px] font-mono-num text-white/75'

  function handleSliderChange(next: number | number[]) {
    if (typeof next === 'number' && Number.isFinite(next)) {
      onSeek(next)
    }
  }

  const vehicleCode = $derived(
    playerVehicle === 'tesla' ? 'TSLA' : playerVehicle === 'hatchback' ? 'SDN' : 'CAR',
  )
  const vehicleName = $derived(
    playerVehicle === 'tesla'
      ? 'Tesla Model S'
      : playerVehicle === 'hatchback'
        ? 'Midnight Sedan'
        : 'Pearl Coupe',
  )
</script>

{#snippet routeScrubber(testId: string)}
  <Slider
    data-testid={testId}
    value={currentDistanceM}
    min={0}
    max={maxDistanceM}
    step={1}
    largeStep={100}
    format={(val) => formatDistance(val)}
    onValueChange={handleSliderChange}
    class="relative flex-1 flex items-center"
  >
    <SliderControl class="relative w-full h-5 flex items-center cursor-pointer">
      <SliderTrack
        class={`w-full h-[2px] rounded-full ${isDark ? 'bg-white/15' : 'bg-black/12'}`}
      >
        <SliderIndicator class={`rounded-full ${isDark ? 'bg-white' : 'bg-neutral-950'}`} />
        {#each route.checkpoints as cp, idx}
          {#if idx > 0 && idx < route.checkpoints.length - 1}
            {@const pct = Math.min(99, Math.max(1, (cp.distanceM / frame.totalDistanceM) * 100))}
            {@const isManeuver =
              cp.kind === 'uphill-park' ||
              cp.kind === 'parallel-park' ||
              cp.kind === 'three-point-turn' ||
              cp.kind === 'lane-change'}
            {@const isStop = cp.kind === 'stop-sign'}
            <span
              class={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full z-[1] ${
                isManeuver
                  ? 'w-1.5 h-1.5 bg-amber-500'
                  : isStop
                    ? 'w-1 h-1 bg-red-500/80'
                    : isDark
                      ? 'w-1 h-1 bg-white/25'
                      : 'w-1 h-1 bg-black/20'
              }`}
              style={`left: ${pct}%;`}
            ></span>
          {/if}
        {/each}
        <SliderThumb
          aria-label="Route progress scrubber"
          class={`w-3 h-3 rounded-full shadow-sm z-10 cursor-grab active:cursor-grabbing border ${
            isDark
              ? 'bg-white border-neutral-950/30'
              : 'bg-neutral-950 border-white/80'
          }`}
        />
      </SliderTrack>
    </SliderControl>
  </Slider>
{/snippet}

<!-- Minimalist Floating Spatial Capsule Dock -->
<footer
  data-testid="playback-dock"
  class="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-2.5 sm:px-4 pb-safe"
>
  <div
    class={`pointer-events-auto w-full md:w-auto md:min-w-[680px] max-w-[780px] rounded-2xl border backdrop-blur-2xl transition-colors duration-200 px-3 sm:px-3.5 ${
      isDark
        ? 'bg-[#111113]/88 text-white border-white/[0.08] shadow-[0_14px_40px_-12px_rgba(0,0,0,0.75)]'
        : 'bg-white/88 text-neutral-950 border-black/[0.08] shadow-[0_12px_36px_-12px_rgba(0,0,0,0.16)]'
    }`}
  >
    <!-- Mobile Compact Hairline Scrubber (< md) -->
    <div class="flex md:hidden items-center gap-2.5 pt-2.5 pb-1">
      <span
        class={`text-[11px] font-mono-num w-9 shrink-0 ${
          isDark ? 'text-white/50' : 'text-neutral-500'
        }`}
      >
        {formatDistance(frame.distanceM)}
      </span>
      {@render routeScrubber('route-scrubber-mobile')}
      <span
        class={`text-[11px] font-mono-num w-9 text-right shrink-0 ${
          isDark ? 'text-white/35' : 'text-neutral-400'
        }`}
      >
        {formatDistance(frame.totalDistanceM)}
      </span>
    </div>

    <!-- Single Quiet Control Row: Play · Hairline Scrubber · View · Search · Steps · Controls -->
    <div class="h-12 md:h-[52px] flex items-center justify-between gap-2 sm:gap-3">
      <!-- Left: Primary Monochrome Drive CTA + Quiet View Switcher -->
      <div class="flex items-center gap-2 min-w-0">
        <Tooltip delay={400} shortcut="Space">
          <TooltipTrigger
            data-testid="play-pause-btn"
            onclick={onTogglePlay}
            class={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl font-medium text-[12.5px] tracking-[-0.01em] active:scale-[0.97] cursor-pointer transition outline-none focus-visible:ring-2 ${
              isDark
                ? 'bg-white hover:bg-neutral-200 text-neutral-950 focus-visible:ring-white/40'
                : 'bg-neutral-950 hover:bg-neutral-800 text-white focus-visible:ring-neutral-950/30'
            }`}
          >
            {#if isPlaying}
              <Pause class="w-3.5 h-3.5 fill-current" />
              <span>Pause</span>
            {:else}
              <Play class="w-3.5 h-3.5 fill-current" />
              <span>{frame.progress > 0.99 ? 'Replay' : 'Drive'}</span>
            {/if}
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={10} class={tooltipClass}>
            <span>{isPlaying ? 'Pause' : 'Drive'}</span>
            <TooltipShortcut class={shortcutChipClass} />
          </TooltipContent>
        </Tooltip>

        <!-- Quiet Monochrome View Switcher: Split | FSD | Map -->
        <SegmentedControl
          value={layoutMode}
          onValueChange={(next) => {
            if (next === 'split' || next === 'fsd' || next === 'map') onChangeLayout(next)
          }}
          loop={true}
          aria-label="Display view mode"
          class={`relative flex items-center rounded-xl p-0.5 ${
            isDark ? 'bg-white/[0.06]' : 'bg-black/[0.045]'
          }`}
        >
          <SegmentedControlIndicator
            class={`rounded-[10px] ${
              isDark ? 'bg-white/[0.14]' : 'bg-white shadow-2xs'
            }`}
          />
          <SegmentedControlItem
            value="split"
            data-testid="layout-split-btn"
            title="Split View · V"
            class={`relative z-10 inline-flex items-center gap-1.5 h-7 px-2 sm:px-2.5 rounded-[10px] text-[12px] font-normal transition-colors cursor-pointer outline-none ${
              layoutMode === 'split'
                ? isDark
                  ? 'text-white font-medium'
                  : 'text-neutral-950 font-medium'
                : isDark
                  ? 'text-white/45 hover:text-white/80'
                  : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Columns2 class="w-3.5 h-3.5 stroke-[1.75]" />
            <span class="hidden sm:inline">Split</span>
          </SegmentedControlItem>
          <SegmentedControlItem
            value="fsd"
            data-testid="layout-fsd-btn"
            title="3D View · V"
            class={`relative z-10 inline-flex items-center gap-1.5 h-7 px-2 sm:px-2.5 rounded-[10px] text-[12px] font-normal transition-colors cursor-pointer outline-none ${
              layoutMode === 'fsd'
                ? isDark
                  ? 'text-white font-medium'
                  : 'text-neutral-950 font-medium'
                : isDark
                  ? 'text-white/45 hover:text-white/80'
                  : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Car class="w-3.5 h-3.5 stroke-[1.75]" />
            <span class="hidden sm:inline">3D</span>
          </SegmentedControlItem>
          <SegmentedControlItem
            value="map"
            data-testid="layout-map-btn"
            title="Map View · V"
            class={`relative z-10 inline-flex items-center gap-1.5 h-7 px-2 sm:px-2.5 rounded-[10px] text-[12px] font-normal transition-colors cursor-pointer outline-none ${
              layoutMode === 'map'
                ? isDark
                  ? 'text-white font-medium'
                  : 'text-neutral-950 font-medium'
                : isDark
                  ? 'text-white/45 hover:text-white/80'
                  : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <MapIcon class="w-3.5 h-3.5 stroke-[1.75]" />
            <span class="hidden sm:inline">Map</span>
          </SegmentedControlItem>
        </SegmentedControl>
      </div>

      <!-- Center: Desktop Hairline Route Scrubber -->
      <div class="hidden md:flex items-center gap-2.5 flex-1 max-w-[260px]">
        <span
          class={`text-[11.5px] font-mono-num w-10 shrink-0 ${
            isDark ? 'text-white/50' : 'text-neutral-500'
          }`}
        >
          {formatDistance(frame.distanceM)}
        </span>
        {@render routeScrubber('route-scrubber-desktop')}
        <span
          class={`text-[11.5px] font-mono-num w-10 text-right shrink-0 ${
            isDark ? 'text-white/35' : 'text-neutral-400'
          }`}
        >
          {formatDistance(frame.totalDistanceM)}
        </span>
      </div>

      <!-- Right: Quiet Utility Actions (Search · Steps · Controls Popover) -->
      <div class="flex items-center gap-1 shrink-0">
        <Tooltip delay={400} shortcut="mod+k">
          <TooltipTrigger
            data-testid="command-palette-btn"
            onclick={onOpenCommandPalette}
            aria-label="Open command palette"
            class={`inline-flex items-center justify-center w-8 h-8 rounded-xl transition cursor-pointer outline-none ${
              isDark
                ? 'text-white/60 hover:text-white hover:bg-white/[0.08]'
                : 'text-neutral-600 hover:text-neutral-950 hover:bg-black/[0.05]'
            }`}
          >
            <Search class="w-4 h-4 stroke-[1.75]" />
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={10} class={tooltipClass}>
            <span>Search</span>
            <TooltipShortcut class={shortcutChipClass} />
          </TooltipContent>
        </Tooltip>

        <Tooltip delay={400}>
          <TooltipTrigger
            data-testid="drawer-toggle-btn"
            onclick={onToggleDrawer}
            aria-label="Route steps and maneuvers"
            class={`inline-flex items-center justify-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-xl text-[12px] font-normal transition cursor-pointer outline-none ${
              drawerOpen
                ? isDark
                  ? 'bg-white/[0.14] text-white font-medium'
                  : 'bg-black/[0.08] text-neutral-950 font-medium'
                : isDark
                  ? 'text-white/65 hover:text-white hover:bg-white/[0.08]'
                  : 'text-neutral-600 hover:text-neutral-950 hover:bg-black/[0.05]'
            }`}
          >
            <ListChecks class="w-4 h-4 stroke-[1.75]" />
            <span class="hidden sm:inline">Steps</span>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={10} class={tooltipClass}>
            <span>Route steps & maneuvers</span>
          </TooltipContent>
        </Tooltip>

        <!-- Quiet Controls Popover (Speed · Vehicle · Appearance · Quiz · Voice · Prev/Next) -->
        <Popover bind:open={controlsOpen}>
          <PopoverTrigger
            data-testid="cockpit-settings-btn"
            aria-label="Cockpit controls and settings"
            class={`relative inline-flex items-center justify-center w-8 h-8 rounded-xl transition cursor-pointer outline-none ${
              controlsOpen
                ? isDark
                  ? 'bg-white/[0.14] text-white'
                  : 'bg-black/[0.08] text-neutral-950'
                : isDark
                  ? 'text-white/65 hover:text-white hover:bg-white/[0.08]'
                  : 'text-neutral-600 hover:text-neutral-950 hover:bg-black/[0.05]'
            }`}
          >
            <SlidersHorizontal class="w-4 h-4 stroke-[1.75]" />
            {#if hasActiveStudyMode}
              <span
                class={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                  quizMode ? 'bg-amber-500' : isDark ? 'bg-white' : 'bg-neutral-950'
                }`}
              ></span>
            {/if}
          </PopoverTrigger>

          <PopoverContent
            data-testid="cockpit-settings-menu"
            side="top"
            align="end"
            sideOffset={12}
            class={`z-50 w-64 rounded-2xl border p-2 shadow-2xl backdrop-blur-2xl space-y-1 ${
              isDark
                ? 'bg-[#141416]/96 text-white border-white/[0.09]'
                : 'bg-white/96 text-neutral-950 border-black/[0.08]'
            }`}
          >
            <!-- Checkpoint Stepper -->
            <div class="flex items-center justify-between px-2 py-1">
              <span class={`text-[12px] ${isDark ? 'text-white/55' : 'text-neutral-500'}`}>
                Checkpoint
              </span>
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  onclick={onPrevCheckpoint}
                  aria-label="Previous checkpoint"
                  class={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.06] hover:bg-white/[0.12] text-white/80'
                      : 'bg-black/[0.04] hover:bg-black/[0.08] text-neutral-700'
                  }`}
                >
                  <SkipBack class="w-3.5 h-3.5 stroke-[1.75]" />
                </button>
                <button
                  type="button"
                  onclick={onNextCheckpoint}
                  aria-label="Next checkpoint"
                  class={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.06] hover:bg-white/[0.12] text-white/80'
                      : 'bg-black/[0.04] hover:bg-black/[0.08] text-neutral-700'
                  }`}
                >
                  <SkipForward class="w-3.5 h-3.5 stroke-[1.75]" />
                </button>
              </div>
            </div>

            <div class={`h-px mx-2 ${isDark ? 'bg-white/[0.07]' : 'bg-black/[0.06]'}`}></div>

            <!-- Speed -->
            <button
              type="button"
              data-testid="speed-mult-btn"
              onclick={onCycleSpeed}
              class={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[12.5px] transition cursor-pointer ${
                isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-black/[0.04]'
              }`}
            >
              <span class="inline-flex items-center gap-2">
                <Gauge class="w-3.5 h-3.5 stroke-[1.75] opacity-60" />
                <span>Playback Speed</span>
              </span>
              <span
                class={`font-mono-num text-[12px] font-medium px-2 py-0.5 rounded-md ${
                  isDark ? 'bg-white/[0.08] text-white' : 'bg-black/[0.05] text-neutral-900'
                }`}
              >
                {speedMultiplier}×
              </span>
            </button>

            <!-- Vehicle -->
            <button
              type="button"
              data-testid="vehicle-switch-btn"
              onclick={onCycleVehicle}
              class={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[12.5px] transition cursor-pointer ${
                isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-black/[0.04]'
              }`}
            >
              <span class="inline-flex items-center gap-2">
                <Car class="w-3.5 h-3.5 stroke-[1.75] opacity-60" />
                <span>{vehicleName}</span>
              </span>
              <span
                class={`font-mono-num text-[11px] font-medium px-2 py-0.5 rounded-md ${
                  isDark ? 'bg-white/[0.08] text-white/80' : 'bg-black/[0.05] text-neutral-700'
                }`}
              >
                {vehicleCode}
              </span>
            </button>

            <!-- Day / Dark Theme -->
            <button
              type="button"
              data-testid="lighting-toggle-btn"
              onclick={onToggleDarkMode}
              class={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[12.5px] transition cursor-pointer ${
                isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-black/[0.04]'
              }`}
            >
              <span class="inline-flex items-center gap-2">
                {#if isDark}
                  <Moon class="w-3.5 h-3.5 stroke-[1.75] opacity-70" />
                  <span>Appearance</span>
                {:else}
                  <Sun class="w-3.5 h-3.5 stroke-[1.75] opacity-70" />
                  <span>Appearance</span>
                {/if}
              </span>
              <span class={`text-[12px] ${isDark ? 'text-white/55' : 'text-neutral-500'}`}>
                {isDark ? 'Dark' : 'Light'}
              </span>
            </button>

            <div class={`h-px mx-2 ${isDark ? 'bg-white/[0.07]' : 'bg-black/[0.06]'}`}></div>

            <!-- Quiz Mode -->
            <button
              type="button"
              data-testid="quiz-mode-btn"
              onclick={onToggleQuizMode}
              class={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[12.5px] transition cursor-pointer ${
                isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-black/[0.04]'
              }`}
            >
              <span class="inline-flex items-center gap-2">
                <GraduationCap class="w-3.5 h-3.5 stroke-[1.75] opacity-60" />
                <span>Examiner Quiz</span>
              </span>
              <span
                class={`font-mono-num text-[11.5px] font-medium px-2 py-0.5 rounded-full ${
                  quizMode
                    ? 'bg-amber-500/18 text-amber-500'
                    : isDark
                      ? 'text-white/40'
                      : 'text-neutral-400'
                }`}
              >
                {quizMode ? `On · ${readinessPercent}%` : 'Off'}
              </span>
            </button>

            <!-- Voice Coach -->
            <button
              type="button"
              data-testid="voice-btn"
              onclick={onToggleVoice}
              class={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[12.5px] transition cursor-pointer ${
                isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-black/[0.04]'
              }`}
            >
              <span class="inline-flex items-center gap-2">
                {#if voiceEnabled}
                  <Volume2 class="w-3.5 h-3.5 stroke-[1.75] opacity-80" />
                {:else}
                  <VolumeX class="w-3.5 h-3.5 stroke-[1.75] opacity-50" />
                {/if}
                <span>Voice Coach</span>
              </span>
              <span
                class={`text-[11.5px] font-medium ${
                  voiceEnabled
                    ? isDark
                      ? 'text-white'
                      : 'text-neutral-950'
                    : isDark
                      ? 'text-white/40'
                      : 'text-neutral-400'
                }`}
              >
                {voiceEnabled ? 'On' : 'Off'}
              </span>
            </button>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  </div>
</footer>
