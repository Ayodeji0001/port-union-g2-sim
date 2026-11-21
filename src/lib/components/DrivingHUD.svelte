<script lang="ts">
  import {
    ArrowLeft,
    ArrowRight,
    Compass,
    Layers,
    LocateFixed,
    Moon,
    Satellite,
    Sparkles,
    Sun,
    Volume2,
    VolumeX,
  } from 'lucide-svelte'
  import type { CameraMode, G2Route, ManeuverGuideId, MapTheme } from '$lib/domain/schema'
  import type { SimFrame } from '$lib/engine/simulation'

  interface Props {
    routes: readonly G2Route[]
    activeRouteId: string
    frame: SimFrame
    cameraMode: CameraMode
    mapTheme: MapTheme
    cameraLocked: boolean
    voiceEnabled: boolean
    onSelectRoute: (routeId: string) => void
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
    cameraMode,
    mapTheme,
    cameraLocked,
    voiceEnabled,
    onSelectRoute,
    onChangeTheme,
    onCycleCamera,
    onRecenter,
    onToggleVoice,
    onOpenManeuver,
  }: Props = $props()

  let layerMenuOpen = $state(false)

  const isDarkMap = $derived(mapTheme !== 'day')
  const pillGlass = $derived(
    isDarkMap
      ? 'glass-dark text-white border border-white/15 hover:bg-slate-900/90'
      : 'glass-light text-slate-900 border border-white/70 hover:bg-white',
  )

  const leftOn = $derived(frame.signal === 'left' || frame.signal === 'hazard')
  const rightOn = $derived(frame.signal === 'right' || frame.signal === 'hazard')
  const activeCp = $derived(frame.activeCheckpoint)

  // Progressive disclosure: show a single crisp 1-line examiner whisper ONLY when actively
  // dwelling, signaling, or on a tested maneuver — keeps the map 100% pure while cruising!
  const whisperText = $derived(
    frame.isDwelling || activeCp.maneuverGuideId || frame.signal !== 'none'
      ? activeCp.examinerChecks[0]
      : null,
  )
</script>

<!-- Floating Right Map Utility Rail (Exact Apple Maps / Google Maps minimalism) -->
<div class="pointer-events-none fixed right-3 sm:right-4 top-32 sm:top-28 z-25 flex flex-col items-end gap-2">
  <!-- Route Quick Switcher Pill (A / B) -->
  <div
    class={`pointer-events-auto flex flex-col p-1 rounded-2xl ${
      isDarkMap ? 'glass-dark border border-white/15' : 'glass-light border border-white/70'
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

  <!-- Map Layer Button + Clean Popover (3D Map / Real Markings Satellite / Night) -->
  <div class="pointer-events-auto relative">
    <button
      type="button"
      data-testid="map-layers-btn"
      onclick={() => (layerMenuOpen = !layerMenuOpen)}
      aria-label="Switch map style"
      title="Map Style (3D Map / 8cm Real Markings Aerial / Night)"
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
        class={`absolute right-13 top-0 p-1.5 rounded-2xl flex flex-col gap-1 min-w-[148px] ${
          isDarkMap
            ? 'glass-dark text-white border border-white/15'
            : 'glass-light text-slate-900 border border-white/80'
        }`}
      >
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
          <span>3D Map</span>
        </button>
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
          <span>Real Markings</span>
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
          <span>Night Nav</span>
        </button>
      </div>
    {/if}
  </div>

  <!-- Camera Mode Toggle (3D Nav / 2D / Overview) -->
  <button
    type="button"
    data-testid="camera-mode-btn"
    onclick={onCycleCamera}
    title={`Camera: ${cameraMode === '3d-nav' ? '3D Nav' : cameraMode === '2d-follow' ? '2D Follow' : 'Overview'}`}
    class={`pointer-events-auto w-11 h-11 rounded-2xl flex flex-col items-center justify-center transition cursor-pointer ${pillGlass}`}
  >
    <Compass class="w-4 h-4 text-blue-500" />
    <span class="text-[8.5px] font-extrabold leading-none mt-0.5 uppercase tracking-tight">
      {cameraMode === '3d-nav' ? '3D' : cameraMode === '2d-follow' ? '2D' : 'ALL'}
    </span>
  </button>

  <!-- Voice Coach Mute/Unmute -->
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
      <Volume2 class="w-4.5 h-4.5" />
    {:else}
      <VolumeX class="w-4.5 h-4.5 opacity-75" />
    {/if}
  </button>

  <!-- Google Maps Re-center Button (Appears ONLY when user pans away) -->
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

<!-- Minimal Bottom-Left Telemetry: Authentic Ontario Speed Sign + Sleek Glass Speedometer -->
<div class="pointer-events-none fixed left-3 sm:left-4 bottom-24 sm:bottom-24 z-20 flex flex-col items-start gap-2">
  {#if whisperText}
    <div
      class={`pointer-events-auto max-w-[260px] sm:max-w-xs px-3 py-1.5 rounded-full flex items-center gap-2 text-[11px] font-semibold ${
        isDarkMap
          ? 'glass-dark text-slate-100 border border-white/15'
          : 'glass-light text-slate-800 border border-white/80'
      }`}
    >
      <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
      <span class="truncate">{whisperText}</span>
      {#if activeCp.maneuverGuideId}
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

  <div class="pointer-events-auto flex items-stretch gap-2">
    <!-- Authentic White/Black Ontario MAXIMUM Sign -->
    <div
      data-testid="speed-limit-sign"
      class="w-13 sm:w-14 rounded-xl bg-white text-slate-950 border-[2.5px] border-slate-900 shadow-lg flex flex-col items-center justify-center py-1 px-1"
    >
      <span class="text-[7.5px] font-black tracking-tight leading-none">MAXIMUM</span>
      <span class="text-xl font-black font-mono-num leading-tight">{frame.speedLimitKmh}</span>
      <span class="text-[7.5px] font-bold text-slate-500 leading-none">km/h</span>
    </div>

    <!-- Sleek Minimal Speed + Gear + Blinking Signal Cluster -->
    <div
      class={`rounded-2xl px-3 py-1.5 flex flex-col justify-between min-w-[92px] ${
        isDarkMap
          ? 'glass-dark text-white border border-white/15'
          : 'glass-light text-slate-900 border border-white/80'
      }`}
    >
      <div class="flex items-center justify-between gap-2">
        <ArrowLeft
          class={`w-3.5 h-3.5 transition ${leftOn ? 'text-amber-500 animate-signal' : 'opacity-20'}`}
        />
        <span
          class={`text-[9.5px] font-mono-num font-black px-1.5 py-0.5 rounded-md ${
            frame.gear === 'P'
              ? isDarkMap
                ? 'bg-emerald-500/25 text-emerald-300'
                : 'bg-emerald-500/18 text-emerald-700'
              : frame.gear === 'R'
                ? isDarkMap
                  ? 'bg-amber-500/25 text-amber-300'
                  : 'bg-amber-500/20 text-amber-700'
                : isDarkMap
                  ? 'bg-white/12 text-slate-200'
                  : 'bg-slate-900/8 text-slate-700'
          }`}
        >
          {frame.gear}
        </span>
        <ArrowRight
          class={`w-3.5 h-3.5 transition ${rightOn ? 'text-amber-500 animate-signal' : 'opacity-20'}`}
        />
      </div>

      <div class="flex items-baseline justify-center gap-0.5 mt-0.5">
        <span
          data-testid="live-speed"
          class={`text-2xl font-black font-mono-num leading-none ${
            frame.isBraking ? 'text-amber-500' : ''
          }`}
        >
          {frame.speedKmh}
        </span>
        <span class="text-[9.5px] opacity-60 font-bold">km/h</span>
      </div>
    </div>
  </div>
</div>
