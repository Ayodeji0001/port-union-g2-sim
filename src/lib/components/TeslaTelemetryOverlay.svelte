<script lang="ts">
  import { BookOpen, Car, ChevronLeft, ChevronRight, Eye } from 'lucide-svelte'
  import type { G2Route, ManeuverGuideId, MapTheme } from '$lib/domain/schema'
  import { evaluateScenarioCue, type ScenarioCue } from '$lib/engine/scenarioCoach'
  import { selectBannerCheckpoint, type SimFrame } from '$lib/engine/simulation'
  import type { WorldSnapshot } from '$lib/engine/traffic'
  import type { DriveCameraStyle } from '$lib/three/worldEngine'

  interface Props {
    route: G2Route
    frame: SimFrame
    world: WorldSnapshot
    mapTheme: MapTheme
    cameraStyle: DriveCameraStyle
    onToggleCameraStyle: () => void
    onOpenManeuver: (id: ManeuverGuideId) => void
  }

  let { route, frame, world, mapTheme, cameraStyle, onToggleCameraStyle, onOpenManeuver }: Props =
    $props()

  const isDark = $derived(mapTheme === 'night')
  const leftOn = $derived(frame.signal === 'left' || frame.signal === 'hazard')
  const rightOn = $derived(frame.signal === 'right' || frame.signal === 'hazard')
  const activeCp = $derived(frame.activeCheckpoint)
  const bannerCp = $derived(selectBannerCheckpoint(frame))
  const scenario: ScenarioCue | null = $derived(evaluateScenarioCue(route, frame, world))

  function dotClass(cue: ScenarioCue): string {
    if (cue.tone === 'danger') return 'bg-red-500'
    if (cue.tone === 'warning') return 'bg-amber-500'
    if (cue.tone === 'success') return 'bg-emerald-500'
    return isDark ? 'bg-neutral-300' : 'bg-neutral-600'
  }

  function labelToneClass(cue: ScenarioCue): string {
    if (cue.tone === 'danger') return isDark ? 'text-red-400' : 'text-red-600'
    if (cue.tone === 'warning') return isDark ? 'text-amber-400' : 'text-amber-700'
    if (cue.tone === 'success') return isDark ? 'text-emerald-400' : 'text-emerald-700'
    return isDark ? 'text-neutral-400' : 'text-neutral-500'
  }
</script>

<!-- Stockholm / Polestar Minimalist Floating Telemetry Header -->
<div class="pointer-events-none absolute inset-x-0 top-0 z-20 p-3.5 sm:p-5 flex flex-col gap-3">
  <div class="flex items-start justify-between gap-3">
    <!-- Left: Borderless Floating Gear + Geist Light Speedometer + Quiet Street -->
    <div class="flex flex-col">
      <div
        class={`flex items-center gap-2.5 text-[11px] font-medium tracking-[0.22em] mb-1 ${
          isDark ? 'text-white/25' : 'text-neutral-950/25'
        }`}
      >
        {#each ['P', 'R', 'N', 'D'] as g}
          <span class={frame.gear === g ? (isDark ? 'text-white' : 'text-neutral-950') : ''}>
            {g}
          </span>
        {/each}
      </div>

      <div class="flex items-baseline gap-1.5">
        <span
          data-testid="live-speed"
          class={`text-[44px] sm:text-[56px] font-light font-mono-num leading-[0.92] tracking-[-0.04em] ${
            isDark ? 'text-white' : 'text-neutral-950'
          }`}
        >
          {frame.speedKmh}
        </span>
        <span
          class={`text-[12px] font-normal tracking-tight ${
            isDark ? 'text-white/45' : 'text-neutral-950/45'
          }`}
        >
          km/h
        </span>
      </div>

      <div
        class={`text-[13px] font-normal truncate max-w-[200px] sm:max-w-[260px] mt-1 ${
          isDark ? 'text-white/55' : 'text-neutral-950/55'
        }`}
      >
        {activeCp.street}
      </div>
    </div>

    <!-- Right: Quiet Borderless Signal/Steering + Authentic Minimal Speed Sign + Subtle POV Toggle -->
    <div class="flex flex-col items-end gap-2">
      <div class="flex items-center gap-2.5">
        <div
          class={`flex items-center gap-1 ${isDark ? 'text-white/75' : 'text-neutral-900/75'}`}
          title="Live steering and turn signals"
        >
          <span
            class={`flex items-center justify-center transition ${
              leftOn
                ? 'text-emerald-500 animate-signal'
                : isDark
                  ? 'text-white/18'
                  : 'text-neutral-950/18'
            }`}
          >
            <ChevronLeft class="w-4 h-4 stroke-[2]" />
          </span>

          <svg
            viewBox="0 0 24 24"
            class={`w-5 h-5 ${isDark ? 'text-white/75' : 'text-neutral-800/80'}`}
            style={`transform: rotate(${frame.wheelSteerDeg * 3.5}deg); transition: transform 160ms ease;`}
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" />
            <circle cx="12" cy="12" r="1.8" fill="currentColor" />
            <line x1="12" y1="13.8" x2="12" y2="21" stroke="currentColor" stroke-width="1.8" />
            <line x1="3.8" y1="10.5" x2="10.2" y2="11.5" stroke="currentColor" stroke-width="1.8" />
            <line x1="20.2" y1="10.5" x2="13.8" y2="11.5" stroke="currentColor" stroke-width="1.8" />
          </svg>

          <span
            class={`flex items-center justify-center transition ${
              rightOn
                ? 'text-emerald-500 animate-signal'
                : isDark
                  ? 'text-white/18'
                  : 'text-neutral-950/18'
            }`}
          >
            <ChevronRight class="w-4 h-4 stroke-[2]" />
          </span>
        </div>

        <!-- Crisp Minimal Ontario Regulatory Speed Sign -->
        <div
          data-testid="speed-limit-sign"
          class="w-11 rounded-lg bg-white text-neutral-950 border border-neutral-900/80 shadow-xs flex flex-col items-center justify-center py-1 px-0.5"
        >
          <span class="text-[6.5px] font-medium tracking-[0.08em] leading-none text-neutral-600">
            MAX
          </span>
          <span class="text-[18px] font-semibold font-mono-num leading-none tracking-tight mt-0.5">
            {frame.speedLimitKmh}
          </span>
        </div>
      </div>

      <!-- Quiet Camera Angle Toggle -->
      <button
        type="button"
        data-testid={cameraStyle === 'driver' ? 'view-chase-btn' : 'view-driver-btn'}
        onclick={onToggleCameraStyle}
        title={cameraStyle === 'driver' ? 'Switch to Chase View' : 'Switch to Driver POV'}
        class={`pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-normal tracking-tight transition cursor-pointer backdrop-blur-2xl border ${
          isDark
            ? 'bg-[#111113]/72 hover:bg-[#1a1a1d]/90 text-white/75 hover:text-white border-white/[0.08]'
            : 'bg-white/78 hover:bg-white/95 text-neutral-700 hover:text-neutral-950 border-black/[0.08] shadow-2xs'
        }`}
      >
        {#if cameraStyle === 'driver'}
          <Car class="w-3.5 h-3.5 stroke-[1.75] opacity-70" />
          <span>Chase</span>
        {:else}
          <Eye class="w-3.5 h-3.5 stroke-[1.75] opacity-70" />
          <span>Driver POV</span>
        {/if}
      </button>
    </div>
  </div>

  <!-- Quiet Contextual Examiner Cue (No shouting badges, no mid-word truncation) -->
  {#if scenario}
    <div
      data-testid="scenario-coach-card"
      class={`pointer-events-auto self-start max-w-[min(100%,400px)] px-3.5 py-2.5 rounded-2xl flex items-start gap-2.5 backdrop-blur-2xl border transition-colors ${
        isDark
          ? 'bg-[#111113]/82 text-white border-white/[0.08] shadow-[0_8px_28px_-10px_rgba(0,0,0,0.65)]'
          : 'bg-white/86 text-neutral-950 border-black/[0.08] shadow-[0_8px_24px_-10px_rgba(0,0,0,0.12)]'
      }`}
    >
      <span class={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${dotClass(scenario)}`}></span>

      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2 flex-wrap">
          <span
            data-testid="scenario-sign-badge"
            class={`text-[11px] font-medium tracking-[0.02em] ${labelToneClass(scenario)}`}
          >
            {scenario.signLabel}
          </span>
          <span class={`text-[13px] font-medium tracking-[-0.01em] leading-snug`}>
            {scenario.headline}
          </span>
        </div>
        <p
          class={`text-[12px] font-normal leading-relaxed mt-0.5 line-clamp-2 ${
            isDark ? 'text-white/55' : 'text-neutral-600'
          }`}
        >
          {scenario.action}
        </p>
      </div>

      {#if bannerCp.maneuverGuideId && scenario.tone !== 'danger'}
        <button
          type="button"
          onclick={() => bannerCp.maneuverGuideId && onOpenManeuver(bannerCp.maneuverGuideId)}
          class={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium shrink-0 cursor-pointer border transition ${
            isDark
              ? 'bg-white/[0.06] hover:bg-white/[0.12] text-white/85 border-white/[0.08]'
              : 'bg-black/[0.04] hover:bg-black/[0.08] text-neutral-800 border-black/[0.08]'
          }`}
        >
          <BookOpen class="w-3 h-3 stroke-[1.75] opacity-75" />
          <span>Guide</span>
        </button>
      {/if}
    </div>
  {/if}
</div>
