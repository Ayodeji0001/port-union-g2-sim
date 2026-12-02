<script lang="ts">
  import {
    SegmentedControl,
    SegmentedControlIndicator,
    SegmentedControlItem,
  } from '@ui-sdk/svelte/segmented-control'
  import { useShortcutHint } from '@ui-sdk/svelte/shortcuts'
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
    GraduationCap,
    ListChecks,
    Map as MapIcon,
    Moon,
    Pause,
    Play,
    Search,
    SkipBack,
    SkipForward,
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

  const isDark = $derived(mapTheme === 'night')
  const commandShortcutHint = useShortcutHint('mod+k')
  const maxDistanceM = $derived(Math.max(1, Math.round(frame.totalDistanceM)))
  const currentDistanceM = $derived(Math.min(maxDistanceM, Math.max(0, Math.round(frame.distanceM))))

  const tooltipClass = $derived(
    `z-50 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold border shadow-lg backdrop-blur-xl pointer-events-none ${
      isDark
        ? 'bg-[#1a202c]/96 text-slate-100 border-white/12'
        : 'bg-slate-900/95 text-white border-slate-900/20'
    }`,
  )
  const shortcutChipClass =
    'px-1 py-0.5 rounded bg-white/14 text-[9.5px] font-mono-num font-bold tracking-tight text-slate-200'

  function handleSliderChange(next: number | number[]) {
    if (typeof next === 'number' && Number.isFinite(next)) {
      onSeek(next)
    }
  }
</script>

{#snippet routeScrubber(showCheckpoints: boolean, testId: string)}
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
        class={`w-full h-1.5 rounded-full ${isDark ? 'bg-white/14' : 'bg-slate-900/12'}`}
      >
        <SliderIndicator class="rounded-full bg-blue-600" />
        {#if showCheckpoints}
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
                    ? `w-2 h-2 bg-amber-400 ring-1 ${isDark ? 'ring-slate-950' : 'ring-white'}`
                    : isStop
                      ? 'w-1.5 h-1.5 bg-red-500'
                      : isDark
                        ? 'w-1 h-1 bg-white/40'
                        : 'w-1 h-1 bg-slate-400'
                }`}
                style={`left: ${pct}%;`}
              ></span>
            {/if}
          {/each}
        {/if}
        <SliderThumb
          aria-label="Route progress scrubber"
          class="w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white shadow-md z-10 cursor-grab active:cursor-grabbing"
        />
      </SliderTrack>
    </SliderControl>
  </Slider>
{/snippet}

<!-- Map-Harmonized Full-Width Bottom Control Bar (Adapts Cleanly to Day Positron & Dark Obsidian Map!) -->
<footer
  data-testid="playback-dock"
  class={`shrink-0 z-30 border-t pb-safe px-2 sm:px-4 backdrop-blur-xl transition-colors duration-200 ${
    isDark
      ? 'bg-[#141922]/96 text-slate-100 border-white/10'
      : 'bg-[#f8fafc]/96 text-slate-800 border-slate-900/10'
  }`}
>
  <!-- Mobile Compact Scrubber Row (< md) -->
  <div class="flex md:hidden items-center gap-2 pt-2 pb-1">
    <span
      class={`text-[10px] font-mono-num font-semibold w-9 shrink-0 ${
        isDark ? 'text-slate-400' : 'text-slate-500'
      }`}
    >
      {formatDistance(frame.distanceM)}
    </span>
    {@render routeScrubber(true, 'route-scrubber-mobile')}
    <span
      class={`text-[10px] font-mono-num font-semibold w-9 text-right shrink-0 ${
        isDark ? 'text-slate-500' : 'text-slate-400'
      }`}
    >
      {formatDistance(frame.totalDistanceM)}
    </span>
  </div>

  <!-- Main Single-Row Map-Native Control Bar -->
  <div class="h-12 md:h-14 flex items-center justify-between gap-1 sm:gap-3">
    <!-- Left: Transport + Speed + 3-View Layout Switcher -->
    <div class="flex items-center gap-1 sm:gap-1.5 min-w-0">
      <Tooltip delay={380} shortcut="Space">
        <TooltipTrigger
          data-testid="play-pause-btn"
          onclick={onTogglePlay}
          class="inline-flex items-center gap-1 sm:gap-1.5 h-8 sm:h-9 px-2 sm:px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-95 text-white font-semibold text-xs shadow-xs cursor-pointer transition outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          {#if isPlaying}
            <Pause class="w-3.5 h-3.5 fill-current" />
            <span>Pause</span>
          {:else}
            <Play class="w-3.5 h-3.5 fill-current" />
            <span>{frame.progress > 0.99 ? 'Replay' : 'Drive'}</span>
          {/if}
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={8} class={tooltipClass}>
          <span>{isPlaying ? 'Pause simulation' : 'Start drive'}</span>
          <TooltipShortcut class={shortcutChipClass} />
        </TooltipContent>
      </Tooltip>

      <Tooltip delay={380} shortcut="ArrowLeft">
        <TooltipTrigger
          onclick={onPrevCheckpoint}
          aria-label="Previous checkpoint"
          class={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            isDark
              ? 'hover:bg-white/10 text-slate-300'
              : 'hover:bg-slate-900/7 text-slate-600'
          }`}
        >
          <SkipBack class="w-3.5 h-3.5" />
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={8} class={tooltipClass}>
          <span>Previous step</span>
          <TooltipShortcut class={shortcutChipClass} />
        </TooltipContent>
      </Tooltip>

      <Tooltip delay={380} shortcut="ArrowRight">
        <TooltipTrigger
          onclick={onNextCheckpoint}
          aria-label="Next checkpoint"
          class={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            isDark
              ? 'hover:bg-white/10 text-slate-300'
              : 'hover:bg-slate-900/7 text-slate-600'
          }`}
        >
          <SkipForward class="w-3.5 h-3.5" />
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={8} class={tooltipClass}>
          <span>Next step</span>
          <TooltipShortcut class={shortcutChipClass} />
        </TooltipContent>
      </Tooltip>

      <Tooltip delay={380}>
        <TooltipTrigger
          data-testid="speed-mult-btn"
          onclick={onCycleSpeed}
          class={`h-8 px-1.5 sm:px-2.5 rounded-lg text-[11px] font-mono-num font-bold border transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            isDark
              ? 'bg-white/6 hover:bg-white/12 text-slate-100 border-white/10'
              : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-900/10 shadow-2xs'
          }`}
        >
          {speedMultiplier}×
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={8} class={tooltipClass}>
          <span>Cycle playback speed</span>
        </TooltipContent>
      </Tooltip>

      <!-- Accessible 3-View Layout Switcher with Smooth Sliding Indicator: Split | FSD | Map -->
      <SegmentedControl
        value={layoutMode}
        onValueChange={(next) => {
          if (next === 'split' || next === 'fsd' || next === 'map') onChangeLayout(next)
        }}
        loop={true}
        aria-label="Tesla display view mode"
        class={`relative flex items-center rounded-xl p-0.5 border ${
          isDark
            ? 'bg-white/6 border-white/10'
            : 'bg-slate-900/[0.045] border-slate-900/10'
        }`}
      >
        <SegmentedControlIndicator class="rounded-lg bg-blue-600 shadow-xs" />
        <SegmentedControlItem
          value="split"
          data-testid="layout-split-btn"
          title="Split-Screen (3D FSD + Navigation Map) · V"
          class={`relative z-10 inline-flex items-center gap-1 h-7 px-1.5 sm:px-2 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            layoutMode === 'split'
              ? 'text-white'
              : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          <Columns2 class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Split</span>
        </SegmentedControlItem>
        <SegmentedControlItem
          value="fsd"
          data-testid="layout-fsd-btn"
          title="Fullscreen 3D FSD View · V"
          class={`relative z-10 inline-flex items-center gap-1 h-7 px-1.5 sm:px-2 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            layoutMode === 'fsd'
              ? 'text-white'
              : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          <Car class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">FSD</span>
        </SegmentedControlItem>
        <SegmentedControlItem
          value="map"
          data-testid="layout-map-btn"
          title="Fullscreen Navigation Map · V"
          class={`relative z-10 inline-flex items-center gap-1 h-7 px-1.5 sm:px-2 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            layoutMode === 'map'
              ? 'text-white'
              : isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          <MapIcon class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Map</span>
        </SegmentedControlItem>
      </SegmentedControl>
    </div>

    <!-- Center: Desktop Precision Route Scrubber (@ui-sdk/svelte/slider) with Checkpoint Markers -->
    <div class="hidden md:flex items-center gap-2.5 flex-1 max-w-md">
      <span
        class={`text-[10.5px] font-mono-num font-semibold w-10 shrink-0 ${
          isDark ? 'text-slate-400' : 'text-slate-600'
        }`}
      >
        {formatDistance(frame.distanceM)}
      </span>
      {@render routeScrubber(true, 'route-scrubber-desktop')}
      <span
        class={`text-[10.5px] font-mono-num font-semibold w-10 text-right shrink-0 ${
          isDark ? 'text-slate-500' : 'text-slate-400'
        }`}
      >
        {formatDistance(frame.totalDistanceM)}
      </span>
    </div>

    <!-- Right: Command Palette (⌘K) + Vehicle Picker + Day/Dark + Voice + Quiz + Steps -->
    <div class="flex items-center gap-1 sm:gap-1.5 shrink-0">
      <Tooltip delay={380} shortcut="mod+k">
        <TooltipTrigger
          data-testid="command-palette-btn"
          onclick={onOpenCommandPalette}
          aria-label="Open command palette"
          class={`inline-flex items-center justify-center gap-1.5 h-8 w-7 sm:w-auto sm:px-2 rounded-lg text-[10.5px] font-semibold border transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            isDark
              ? 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-900/10 shadow-2xs'
          }`}
        >
          <Search class="w-3.5 h-3.5" />
          <span
            class={`hidden xl:inline font-mono-num text-[10px] ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {commandShortcutHint.text}
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={8} class={tooltipClass}>
          <span>Quick jump & actions</span>
          <TooltipShortcut class={shortcutChipClass} />
        </TooltipContent>
      </Tooltip>

      <button
        type="button"
        data-testid="vehicle-switch-btn"
        onclick={onCycleVehicle}
        title="Switch 3D Vehicle Model (Tesla Model S / Pearl Coupe / Midnight Sedan)"
        class={`h-8 px-1.5 sm:px-2 rounded-lg text-[10px] font-bold uppercase tracking-[0.05em] border transition cursor-pointer ${
          isDark
            ? 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-900/10 shadow-2xs'
        }`}
      >
        {playerVehicle === 'tesla' ? 'TSLA' : playerVehicle === 'hatchback' ? 'SDN' : 'CAR'}
      </button>

      <button
        type="button"
        data-testid="lighting-toggle-btn"
        onclick={onToggleDarkMode}
        aria-label={isDark ? 'Switch to Tesla Day Mode' : 'Switch to Tesla Dark Mode'}
        title={isDark ? 'Tesla Dark Mode (Tap for Day)' : 'Tesla Day Mode (Tap for Dark)'}
        class={`inline-flex items-center justify-center gap-1 h-8 w-7 sm:w-auto sm:px-2 rounded-lg text-[10px] font-semibold uppercase tracking-[0.05em] border transition cursor-pointer ${
          isDark
            ? 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-900/10 shadow-2xs'
        }`}
      >
        {#if isDark}
          <Moon class="w-3.5 h-3.5 text-blue-400" />
          <span class="hidden lg:inline">Dark</span>
        {:else}
          <Sun class="w-3.5 h-3.5 text-amber-500" />
          <span class="hidden lg:inline">Day</span>
        {/if}
      </button>

      <button
        type="button"
        data-testid="voice-btn"
        onclick={onToggleVoice}
        aria-label={voiceEnabled ? 'Mute voice coach' : 'Enable voice coach'}
        title={voiceEnabled ? 'Voice Coach ON' : 'Voice Coach OFF'}
        class={`hidden sm:flex w-8 h-8 rounded-lg items-center justify-center border transition cursor-pointer ${
          voiceEnabled
            ? 'bg-blue-600 text-white border-blue-500'
            : isDark
              ? 'bg-white/6 hover:bg-white/12 text-slate-300 border-white/10'
              : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-900/10 shadow-2xs'
        }`}
      >
        {#if voiceEnabled}
          <Volume2 class="w-3.5 h-3.5" />
        {:else}
          <VolumeX class="w-3.5 h-3.5 opacity-75" />
        {/if}
      </button>

      <button
        type="button"
        data-testid="quiz-mode-btn"
        onclick={onToggleQuizMode}
        title="Toggle interactive Port Union Quiz Mode"
        class={`inline-flex items-center justify-center gap-1 h-8 w-7 sm:w-auto sm:px-2.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
          quizMode
            ? 'bg-amber-400 text-slate-950 border-amber-500/40'
            : isDark
              ? 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-900/10 shadow-2xs'
        }`}
      >
        <GraduationCap class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">Quiz</span>
        {#if quizMode}
          <span class="hidden sm:inline text-[10px] font-mono-num">{readinessPercent}%</span>
        {/if}
      </button>

      <button
        type="button"
        data-testid="drawer-toggle-btn"
        onclick={onToggleDrawer}
        aria-label="Route steps and maneuvers"
        title={`Route Steps & Maneuvers (${route.checkpoints.length})`}
        class={`inline-flex items-center justify-center gap-1 h-8 w-7 sm:w-auto sm:px-2.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
          drawerOpen
            ? 'bg-blue-600 text-white border-blue-500'
            : isDark
              ? 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/10'
              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-900/10 shadow-2xs'
        }`}
      >
        <ListChecks class="w-3.5 h-3.5" />
        <span class="hidden sm:inline">Steps</span>
      </button>
    </div>
  </div>
</footer>
