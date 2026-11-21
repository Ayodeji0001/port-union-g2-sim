<script lang="ts">
  import { AlertTriangle, ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-svelte'
  import { MANEUVER_GUIDES } from '$lib/data/maneuvers'
  import type { ManeuverGuideId } from '$lib/domain/schema'

  interface Props {
    activeId: ManeuverGuideId | null
    onSelect: (id: ManeuverGuideId) => void
    onClose: () => void
  }

  let { activeId, onSelect, onClose }: Props = $props()

  let stepIdx = $state(0)
  let autoPlay = $state(true)

  const guideIds: readonly ManeuverGuideId[] = [
    'uphill-park',
    'parallel-park',
    'three-point-turn',
    'reverse-park',
  ]

  const guide = $derived(activeId ? MANEUVER_GUIDES[activeId] : null)
  const step = $derived(guide ? guide.steps[stepIdx] ?? guide.steps[0] : null)

  $effect(() => {
    const _id = activeId
    void _id
    stepIdx = 0
  })

  $effect(() => {
    if (!guide || !autoPlay) return
    const timer = window.setInterval(() => {
      stepIdx = (stepIdx + 1) % guide.steps.length
    }, 2800)
    return () => window.clearInterval(timer)
  })
</script>

{#if guide && step}
  <div
    data-testid="maneuver-modal"
    class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm p-2 sm:p-4"
  >
    <div class="w-full max-w-xl rounded-2xl bg-slate-900 text-white border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
      <!-- Header -->
      <div class="flex items-center justify-between px-4 py-3 border-b border-slate-800">
        <div class="min-w-0">
          <h2 class="text-sm sm:text-base font-extrabold truncate">{guide.title}</h2>
          <p class="text-[11px] text-emerald-300 truncate">{guide.portUnionSpot}</p>
        </div>
        <button
          type="button"
          onclick={onClose}
          aria-label="Close maneuver guide"
          class="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Maneuver Switcher Tabs -->
      <div class="flex gap-1 px-3 py-2 bg-slate-950/70 border-b border-slate-800 overflow-x-auto">
        {#each guideIds as id}
          <button
            type="button"
            onclick={() => onSelect(id)}
            class={`px-2.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition cursor-pointer ${
              id === activeId
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {MANEUVER_GUIDES[id].title.split('(')[0].trim()}
          </button>
        {/each}
      </div>

      <!-- Animated Top-Down SVG Stage -->
      <div class="p-4 space-y-3 overflow-y-auto custom-scroll">
        <svg
          viewBox="0 0 320 200"
          class="w-full h-48 sm:h-56 rounded-xl bg-slate-800 border border-slate-700 shadow-inner"
        >
          <!-- Road Surface -->
          <rect x="0" y="20" width="320" height="148" fill="#334155" />

          {#if guide.id === 'reverse-park'}
            <!-- Painted Parking Bays -->
            {#each [50, 104, 158, 212, 266] as x}
              <line x1={x} y1="108" x2={x} y2="188" stroke="#f8fafc" stroke-width="2.5" />
            {/each}
            <line x1="50" y1="188" x2="266" y2="188" stroke="#f8fafc" stroke-width="3" />
            <rect x="131" y="110" width="54" height="76" fill="#10b981" opacity="0.16" />
            <rect x="64" y="122" width="30" height="52" rx="6" fill="#64748b" opacity="0.7" />
            <rect x="224" y="122" width="30" height="52" rx="6" fill="#64748b" opacity="0.7" />
          {:else}
            <!-- Curb & Centerline -->
            <rect x="0" y="164" width="320" height="36" fill="#475569" />
            <line x1="0" y1="164" x2="320" y2="164" stroke="#f8fafc" stroke-width="3.5" />
            <line x1="0" y1="92" x2="320" y2="92" stroke="#facc15" stroke-width="2" stroke-dasharray="10 10" opacity="0.6" />
            {#if guide.id === 'parallel-park'}
              <rect x="200" y="132" width="66" height="26" rx="7" fill="#64748b" stroke="#cbd5e1" stroke-width="1.5" />
              <text x="233" y="148" text-anchor="middle" fill="#ffffff" font-size="7.5" font-weight="700">TARGET CAR</text>
              <rect x="74" y="131" width="70" height="28" rx="6" fill="#10b981" opacity="0.16" stroke="#34d399" stroke-dasharray="4 3" />
            {/if}
            {#if guide.id === 'uphill-park'}
              <text x="22" y="54" fill="#fbbf24" font-size="10" font-weight="800">UPHILL SLOPE ↗</text>
              <text x="160" y="185" text-anchor="middle" fill="#cbd5e1" font-size="9" font-weight="700">CONCRETE CURB</text>
            {/if}
            {#if guide.id === 'three-point-turn'}
              <line x1="0" y1="24" x2="320" y2="24" stroke="#f8fafc" stroke-width="3" />
            {/if}
          {/if}

          <!-- Smoothly Animated Car with Rotating Front Wheels -->
          <g
            style={`transform: translate(${step.carX}px, ${step.carY}px) rotate(${step.carAngleDeg}deg); transition: transform 650ms cubic-bezier(0.22, 1, 0.36, 1);`}
          >
            <!-- Rear Tires -->
            <rect x="-24" y="-14" width="10" height="4" rx="1.5" fill="#0f172a" />
            <rect x="-24" y="10" width="10" height="4" rx="1.5" fill="#0f172a" />
            <!-- Steerable Front Tires -->
            <rect
              x="12"
              y="-15.5"
              width="11"
              height="4.5"
              rx="1.5"
              fill="#34d399"
              style={`transform-box: fill-box; transform-origin: center; transform: rotate(${step.wheelAngleDeg}deg); transition: transform 450ms ease;`}
            />
            <rect
              x="12"
              y="11"
              width="11"
              height="4.5"
              rx="1.5"
              fill="#34d399"
              style={`transform-box: fill-box; transform-origin: center; transform: rotate(${step.wheelAngleDeg}deg); transition: transform 450ms ease;`}
            />
            <!-- Car Body -->
            <rect x="-30" y="-12" width="60" height="24" rx="7" fill="#ffffff" stroke="#1a73e8" stroke-width="2.2" />
            <!-- Windshield -->
            <rect x="4" y="-9" width="11" height="18" rx="2" fill="#1e293b" />
            <!-- Signal indicator -->
            {#if step.signal === 'right'}
              <circle cx="26" cy="10" r="3.5" fill="#f59e0b" class="animate-signal" />
            {:else if step.signal === 'left'}
              <circle cx="26" cy="-10" r="3.5" fill="#f59e0b" class="animate-signal" />
            {/if}
          </g>

          <!-- Live Callout Pill -->
          <rect x="12" y="10" width="176" height="22" rx="11" fill="#0f172a" opacity="0.88" />
          <text x="100" y="24.5" text-anchor="middle" fill="#6ee7b7" font-size="9.5" font-weight="700">
            {step.callout}
          </text>
        </svg>

        <!-- Live Telemetry Badges -->
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="rounded-xl bg-slate-800/90 border border-slate-700/80 py-2 px-2">
            <div class="text-[10px] text-slate-400 uppercase font-bold">Gear</div>
            <div class="text-sm font-mono-num font-black text-emerald-300 mt-0.5">{step.gear}</div>
          </div>
          <div class="rounded-xl bg-slate-800/90 border border-slate-700/80 py-2 px-2">
            <div class="text-[10px] text-slate-400 uppercase font-bold">Front Wheels</div>
            <div class="text-sm font-mono-num font-black text-white mt-0.5">
              {step.wheelAngleDeg < 0 ? 'HARD LEFT' : step.wheelAngleDeg > 0 ? 'HARD RIGHT' : 'STRAIGHT'}
            </div>
          </div>
          <div class="rounded-xl bg-slate-800/90 border border-slate-700/80 py-2 px-2">
            <div class="text-[10px] text-slate-400 uppercase font-bold">Signal</div>
            <div class="text-sm font-mono-num font-black text-amber-300 mt-0.5 uppercase">
              {step.signal}
            </div>
          </div>
        </div>

        <!-- Step Instruction Card -->
        <div class="rounded-xl bg-slate-800/80 border border-slate-700 p-3">
          <div class="text-xs sm:text-sm font-bold text-white">{step.title}</div>
          <p class="text-xs text-slate-300 leading-relaxed mt-1">{step.action}</p>
        </div>

        <!-- Step Controls -->
        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            onclick={() => {
              autoPlay = false
              stepIdx = (stepIdx - 1 + guide.steps.length) % guide.steps.length
            }}
            class="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
          >
            <ChevronLeft class="w-4 h-4" />
            Prev
          </button>

          <div class="flex items-center gap-2">
            <button
              type="button"
              onclick={() => (autoPlay = !autoPlay)}
              class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold cursor-pointer"
            >
              {#if autoPlay}
                <Pause class="w-3.5 h-3.5" />
                Pause
              {:else}
                <Play class="w-3.5 h-3.5" />
                Auto-Step
              {/if}
            </button>
          </div>

          <button
            type="button"
            onclick={() => {
              autoPlay = false
              stepIdx = (stepIdx + 1) % guide.steps.length
            }}
            class="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
          >
            Next
            <ChevronRight class="w-4 h-4" />
          </button>
        </div>

        <!-- Auto-Fail Warning -->
        <div class="rounded-xl bg-red-500/10 border border-red-500/35 px-3 py-2.5 flex items-start gap-2">
          <AlertTriangle class="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <p class="text-[11.5px] text-red-200 leading-snug">
            <strong class="text-red-300">Auto-Fail Trap:</strong> {guide.autoFailRule}
          </p>
        </div>
      </div>
    </div>
  </div>
{/if}
