<script lang="ts">
  import {
    Bus,
    Car,
    Compass,
    Eye,
    Layers,
    LocateFixed,
    Map as MapIcon,
    Moon,
    Satellite,
    Sparkles,
    Sun,
    Volume2,
    VolumeX,
  } from 'lucide-svelte'
  import type { CameraMode, G2Route, ManeuverGuideId, MapTheme } from '$lib/domain/schema'
  import type { SimFrame } from '$lib/engine/simulation'
  import type { WorldSnapshot } from '$lib/engine/traffic'
  import type { PlayerVehicleId } from '$lib/three/worldEngine'

  export type ViewSurface = 'chase' | 'driver' | 'map'

  interface Props {
    routes: readonly G2Route[]
    activeRouteId: string
    frame: SimFrame
    world: WorldSnapshot
    viewSurface: ViewSurface
    playerVehicle: PlayerVehicleId
    cameraMode: CameraMode
    mapTheme: MapTheme
    cameraLocked: boolean
    voiceEnabled: boolean
    onSelectRoute: (routeId: string) => void
    onChangeViewSurface: (view: ViewSurface) => void
    onCycleVehicle: () => void
    onChangeTheme: (theme: MapTheme) => void
    onCycleCamera: () => void
    onRecenter: () => void
    onToggleVoice: () => void
    onOpenManeuver: (id: ManeuverGuideId) => void
  }

  let {
    routes,
    activeRouteId,
    frame,
    world,
    viewSurface,
    playerVehicle,
    cameraMode,
    mapTheme,
    cameraLocked,
    voiceEnabled,
    onSelectRoute,
    onChangeViewSurface,
    onCycleVehicle,
    onChangeTheme,
    onCycleCamera,
    onRecenter,
    onToggleVoice,
    onOpenManeuver,
  }: Props = $props()

  let layerMenuOpen = $state(false)

  const isDarkMap = $derived(viewSurface !== 'map' || mapTheme !== 'day')
  const pillGlass = $derived(
    isDarkMap
      ? 'glass-dark text-white border border-white/15 hover:bg-slate-900/90'
      : 'glass-light text-slate-900 border border-white/75 hover:bg-white',
  )

  const leftOn = $derived(frame.signal === 'left' || frame.signal === 'hazard')
  const rightOn = $derived(frame.signal === 'right' || frame.signal === 'hazard')
  const activeCp = $derived(frame.activeCheckpoint)

  // Radial gauge arc math (240° sweep arc on radius 26)
  const ARC_RADIUS = 25
  const ARC_CIRC = 2 * Math.PI * ARC_RADIUS
  const ARC_SWEEP = ARC_CIRC * (240 / 360)
  const speedRatio = $derived(Math.min(1, frame.speedKmh / 70))
  const speedDashOffset = $derived(ARC_SWEEP * (1 - speedRatio))
  const gaugeStroke = $derived(
    frame.isBraking ? '#f59e0b' : frame.speedKmh >= frame.speedLimitKmh - 2 ? '#10b981' : '#3b82f6',
  )

  const whisperText = $derived(
    world.nearbyAlert
      ? world.nearbyAlert
      : frame.isDwelling || activeCp.maneuverGuideId || frame.signal !== 'none'
        ? activeCp.examinerChecks[0]
        : null,
  )
</script>

<!-- Floating Right Map Controls Rail (Apple Maps Precision) -->
<div class="pointer-events-none fixed right-3 sm:right-4 top-32 sm:top-28 z-25 flex flex-col items-end gap-2">
  <div
    class={`pointer-events-auto flex flex-col p-1 rounded-2xl ${
      isDarkMap ? 'glass-dark border border-white/15' : 'glass-light border border-white/75'
    }`}
    role="group"
    aria-label="Port Union route switcher"
  >
    {#each routes as r, idx}
      <button
        type="button"
        data-testid={`route-tab-${r.id}`}
        onclick={() => onSelectRoute(r.id)}
        title={r.name}
        class={`w-9 h-8 rounded-xl text-xs font-extrabold transition cursor-pointer ${
          r.id === activeRouteId
            ? 'bg-blue-600 text-white shadow-sm'
            : isDarkMap
              ? 'text-slate-300 hover:bg-white/10'
              : 'text-slate-600 hover:bg-slate-900/5'
        }`}
      >
        {idx === 0 ? 'A' : 'B'}
      </button>
    {/each}
  </div>

  <!-- View Surface Switcher: 3D Chase / Driver POV / Aerial Map -->
  <div
    class={`pointer-events-auto flex flex-col p-1 rounded-2xl ${
      isDarkMap ? 'glass-dark border border-white/15' : 'glass-light border border-white/75'
    }`}
    role="group"
    aria-label="Camera perspective switcher"
  >
    <button
      type="button"
      data-testid="view-chase-btn"
      onclick={() => onChangeViewSurface('chase')}
      title="GTA 3D Chase Camera"
      class={`w-9 h-8 rounded-xl flex flex-col items-center justify-center transition cursor-pointer ${
        viewSurface === 'chase' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-300 hover:bg-white/10'
      }`}
    >
      <Car class="w-3.5 h-3.5" />
      <span class="text-[7px] font-extrabold leading-none mt-0.5">3D</span>
    </button>
    <button
      type="button"
      data-testid="view-driver-btn"
      onclick={() => onChangeViewSurface('driver')}
      title="First-Person Driver Seat POV"
      class={`w-9 h-8 rounded-xl flex flex-col items-center justify-center transition cursor-pointer ${
        viewSurface === 'driver' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-300 hover:bg-white/10'
      }`}
    >
      <Eye class="w-3.5 h-3.5" />
      <span class="text-[7px] font-extrabold leading-none mt-0.5">POV</span>
    </button>
    <button
      type="button"
      data-testid="view-map-btn"
      onclick={() => onChangeViewSurface('map')}
      title="Full-Screen Real 8cm Aerial Map"
      class={`w-9 h-8 rounded-xl flex flex-col items-center justify-center transition cursor-pointer ${
        viewSurface === 'map' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-300 hover:bg-white/10'
      }`}
    >
      <MapIcon class="w-3.5 h-3.5" />
      <span class="text-[7px] font-extrabold leading-none mt-0.5">MAP</span>
    </button>
  </div>

  <!-- Vehicle Model Switcher (Pearl Coupe / Tesla Model S / Navy Touring Sedan) -->
  {#if viewSurface !== 'map'}
    <button
      type="button"
      data-testid="vehicle-switch-btn"
      onclick={onCycleVehicle}
      title="Switch 3D Vehicle Model (Pearl Coupe / Tesla Model S / Navy Sedan)"
      class={`pointer-events-auto w-11 h-11 rounded-2xl flex flex-col items-center justify-center transition cursor-pointer ${pillGlass}`}
    >
      <Car class="w-4 h-4 text-emerald-400" />
      <span class="text-[7.5px] font-extrabold leading-none mt-0.5 uppercase tracking-tight">
        {playerVehicle === 'tesla' ? 'TSLA' : playerVehicle === 'hatchback' ? 'SDN' : 'CAR'}
      </span>
    </button>
  {/if}

  <!-- In 3D/POV mode: clean single-tap Day / Night lighting toggle; in MAP mode: full Map Style Popover + Camera Mode -->
  {#if viewSurface !== 'map'}
    <button
      type="button"
      data-testid="lighting-toggle-btn"
      onclick={() => onChangeTheme(mapTheme === 'night' ? 'satellite' : 'night')}
      aria-label={mapTheme === 'night' ? 'Switch to Daylight' : 'Switch to Night Cockpit'}
      title={mapTheme === 'night' ? 'Lighting: Night Cockpit (Tap for Day)' : 'Lighting: Daylight (Tap for Night)'}
      class={`pointer-events-auto w-11 h-11 rounded-2xl flex flex-col items-center justify-center transition cursor-pointer ${pillGlass}`}
    >
      {#if mapTheme === 'night'}
        <Moon class="w-4 h-4 text-blue-300" />
        <span class="text-[8px] font-extrabold leading-none mt-0.5 text-blue-200 tracking-tight">NITE</span>
      {:else}
        <Sun class="w-4 h-4 text-amber-400" />
        <span class="text-[8px] font-extrabold leading-none mt-0.5 text-amber-300 tracking-tight">DAY</span>
      {/if}
    </button>
  {:else}
    <!-- Map Layer Popover (8cm Real Markings Aerial / 3D Vector Map / Night) -->
    <div class="pointer-events-auto relative">
      <button
        type="button"
        data-testid="map-layers-btn"
        onclick={() => (layerMenuOpen = !layerMenuOpen)}
        aria-label="Switch map style"
        title="Map Style (8cm Real Aerial / 3D Map / Night)"
        class={`w-11 h-11 rounded-2xl flex flex-col items-center justify-center transition cursor-pointer ${pillGlass}`}
      >
        {#if mapTheme === 'satellite'}
          <Satellite class="w-4 h-4 text-amber-400" />
          <span class="text-[8px] font-extrabold leading-none mt-0.5 text-amber-300 tracking-tight">8cm</span>
        {:else if mapTheme === 'night'}
          <Moon class="w-4 h-4 text-blue-300" />
          <span class="text-[8px] font-extrabold leading-none mt-0.5 text-blue-200 tracking-tight">NITE</span>
        {:else}
          <Layers class="w-4 h-4 text-slate-800" />
          <span class="text-[8px] font-extrabold leading-none mt-0.5 text-slate-600 tracking-tight">MAP</span>
        {/if}
      </button>

      {#if layerMenuOpen}
        <div
          data-testid="map-layers-menu"
          class={`absolute right-13 top-0 p-1.5 rounded-2xl flex flex-col gap-1 min-w-[156px] ${
            isDarkMap
              ? 'glass-dark text-white border border-white/15'
              : 'glass-light text-slate-900 border border-white/80'
          }`}
        >
          <button
            type="button"
            data-testid="theme-satellite"
            onclick={() => {
              onChangeTheme('satellite')
              layerMenuOpen = false
            }}
            class={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              mapTheme === 'satellite' ? 'bg-amber-400 text-slate-950' : 'hover:bg-slate-500/15'
            }`}
          >
            <Satellite class="w-3.5 h-3.5" />
            <span>Real Aerial (8cm)</span>
          </button>
          <button
            type="button"
            data-testid="theme-day"
            onclick={() => {
              onChangeTheme('day')
              layerMenuOpen = false
            }}
            class={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              mapTheme === 'day' ? 'bg-blue-600 text-white' : 'hover:bg-slate-500/15'
            }`}
          >
            <Sun class="w-3.5 h-3.5" />
            <span>3D Vector Map</span>
          </button>
          <button
            type="button"
            data-testid="theme-night"
            onclick={() => {
              onChangeTheme('night')
              layerMenuOpen = false
            }}
            class={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              mapTheme === 'night' ? 'bg-slate-800 text-white ring-1 ring-white/20' : 'hover:bg-slate-500/15'
            }`}
          >
            <Moon class="w-3.5 h-3.5" />
            <span>Night Cockpit</span>
          </button>
        </div>
      {/if}
    </div>

    <button
      type="button"
      data-testid="camera-mode-btn"
      onclick={onCycleCamera}
      title={`Camera: ${cameraMode === '3d-nav' ? '3D Chase' : cameraMode === '2d-follow' ? '2D Follow' : 'Overview'}`}
      class={`pointer-events-auto w-11 h-11 rounded-2xl flex flex-col items-center justify-center transition cursor-pointer ${pillGlass}`}
    >
      <Compass class="w-4 h-4 text-blue-400" />
      <span class="text-[8px] font-extrabold leading-none mt-0.5 uppercase tracking-tight">
        {cameraMode === '3d-nav' ? '3D' : cameraMode === '2d-follow' ? '2D' : 'ALL'}
      </span>
    </button>
  {/if}

  <button
    type="button"
    data-testid="voice-btn"
    onclick={onToggleVoice}
    aria-label={voiceEnabled ? 'Mute voice coach' : 'Enable voice coach'}
    title={voiceEnabled ? 'Voice Coach ON' : 'Voice Coach OFF'}
    class={`pointer-events-auto w-11 h-11 rounded-2xl flex items-center justify-center transition cursor-pointer ${
      voiceEnabled ? 'bg-blue-600 text-white shadow-lg' : pillGlass
    }`}
  >
    {#if voiceEnabled}
      <Volume2 class="w-4 h-4" />
    {:else}
      <VolumeX class="w-4 h-4 opacity-75" />
    {/if}
  </button>

  {#if !cameraLocked}
    <button
      type="button"
      data-testid="recenter-btn"
      onclick={onRecenter}
      class="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-xl text-xs font-bold cursor-pointer"
    >
      <LocateFixed class="w-3.5 h-3.5" />
      <span>Re-center</span>
    </button>
  {/if}
</div>

<!-- Automotive Digital Instrument Cluster (Bottom-Left: Radial Speedometer + Steering Wheel + Ontario Sign) -->
<div class="pointer-events-none fixed left-3 sm:left-4 bottom-24 sm:bottom-24 z-20 flex flex-col items-start gap-2">
  {#if whisperText}
    <div
      class={`pointer-events-auto max-w-[270px] sm:max-w-sm px-3 py-1.5 rounded-full flex items-center gap-2 text-[11px] font-semibold ${
        world.nearbyAlert
          ? 'bg-red-600/92 text-white shadow-lg ring-1 ring-red-300/40'
          : isDarkMap
            ? 'glass-dark text-slate-100 border border-white/15'
            : 'glass-light text-slate-800 border border-white/80'
      }`}
    >
      {#if world.nearbyAlert}
        <Bus class="w-3.5 h-3.5 shrink-0" />
      {:else}
        <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
      {/if}
      <span class="truncate">{whisperText}</span>
      {#if activeCp.maneuverGuideId && !world.nearbyAlert}
        <button
          type="button"
          onclick={() => activeCp.maneuverGuideId && onOpenManeuver(activeCp.maneuverGuideId)}
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold shrink-0 cursor-pointer hover:bg-amber-300"
        >
          <Sparkles class="w-2.5 h-2.5" />
          Guide
        </button>
      {/if}
    </div>
  {/if}

  <div class="pointer-events-auto flex items-center gap-2">
    <!-- Authentic Ontario Regulatory Speed Limit Sign -->
    <div
      data-testid="speed-limit-sign"
      class="w-13 sm:w-14 h-[68px] rounded-xl bg-white text-slate-950 border-[2.5px] border-slate-900 shadow-lg flex flex-col items-center justify-center py-1 px-1"
    >
      <span class="text-[7px] font-black tracking-tight leading-none">MAXIMUM</span>
      <span class="text-[22px] font-black font-mono-num leading-none mt-0.5">
        {frame.speedLimitKmh}
      </span>
      <span class="text-[7px] font-bold text-slate-500 leading-none mt-0.5">km/h</span>
    </div>

    <!-- Cohesive Automotive Digital Gauge Pod -->
    <div
      class={`h-[68px] rounded-2xl px-2.5 py-1.5 flex items-center gap-2.5 ${
        isDarkMap
          ? 'glass-dark text-white border border-white/15'
          : 'glass-light text-slate-900 border border-white/80'
      }`}
    >
      <!-- Radial SVG Speedometer Arc -->
      <div class="relative w-14 h-14 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 64 64" class="w-full h-full -rotate-[210deg]">
          <circle
            cx="32"
            cy="32"
            r={ARC_RADIUS}
            fill="none"
            stroke="currentColor"
            stroke-opacity="0.14"
            stroke-width="4.5"
            stroke-linecap="round"
            stroke-dasharray={`${ARC_SWEEP} ${ARC_CIRC}`}
          />
          <circle
            cx="32"
            cy="32"
            r={ARC_RADIUS}
            fill="none"
            stroke={gaugeStroke}
            stroke-width="4.5"
            stroke-linecap="round"
            stroke-dasharray={`${ARC_SWEEP} ${ARC_CIRC}`}
            stroke-dashoffset={speedDashOffset}
            style="transition: stroke-dashoffset 140ms linear, stroke 200ms ease;"
          />
        </svg>
        <div class="absolute inset-0 flex flex-col items-center justify-center pt-0.5">
          <span
            data-testid="live-speed"
            class="text-[19px] font-black font-mono-num leading-none tracking-tight"
          >
            {frame.speedKmh}
          </span>
          <span class="text-[7.5px] uppercase font-bold opacity-55 mt-0.5">km/h</span>
        </div>
      </div>

      <!-- Signals + Live Rotating Steering Wheel + P/R/N/D Strip -->
      <div class="flex flex-col items-center justify-between h-full py-0.5 pr-0.5">
        <!-- LED Turn Signals + Rotating Steering Wheel -->
        <div class="flex items-center gap-1.5">
          <span
            class={`text-[11px] font-black leading-none transition ${
              leftOn ? 'text-amber-400 animate-signal' : 'opacity-20'
            }`}
          >
            ◀
          </span>
          <svg
            viewBox="0 0 24 24"
            class="w-5 h-5 opacity-85"
            style={`transform: rotate(${frame.wheelSteerDeg * 3.5}deg); transition: transform 180ms ease;`}
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2" />
            <circle cx="12" cy="12" r="2.2" fill="currentColor" />
            <line x1="12" y1="14" x2="12" y2="21" stroke="currentColor" stroke-width="2" />
            <line x1="3.8" y1="10.5" x2="10" y2="11.5" stroke="currentColor" stroke-width="2" />
            <line x1="20.2" y1="10.5" x2="14" y2="11.5" stroke="currentColor" stroke-width="2" />
          </svg>
          <span
            class={`text-[11px] font-black leading-none transition ${
              rightOn ? 'text-amber-400 animate-signal' : 'opacity-20'
            }`}
          >
            ▶
          </span>
        </div>

        <!-- P R N D Automotive Gear Strip -->
        <div class="flex items-center gap-1 text-[9.5px] font-mono-num font-black">
          {#each ['P', 'R', 'N', 'D'] as g}
            <span
              class={`px-1 py-0.5 rounded transition ${
                frame.gear === g
                  ? g === 'P'
                    ? 'bg-emerald-500 text-slate-950'
                    : g === 'R'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-blue-500 text-white'
                  : 'opacity-30'
              }`}
            >
              {g}
            </span>
          {/each}
        </div>
      </div>
    </div>
  </div>
</div>
