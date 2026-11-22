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
    class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/72 backdrop-blur-md p-2 sm:p-4"
  >
    <div class="w-full max-w-xl rounded-3xl bg-slate-950/95 text-white border border-white/12 shadow-[0_32px_80px_-16px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[92dvh]">
      <div class="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
              G2 Maneuver Studio
            </span>
            <span class="text-[11px] font-mono-num text-slate-400">
              Step {stepIdx + 1} / {guide.steps.length}
            </span>
          </div>
          <h2 class="text-base sm:text-lg font-extrabold tracking-tight truncate mt-0.5">{guide.title}</h2>
          <p class="text-[11px] text-slate-400 truncate">{guide.portUnionSpot}</p>
        </div>
        <button
          type="button"
          onclick={onClose}
          aria-label="Close maneuver guide"
          class="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300 cursor-pointer transition"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Segmented Maneuver Switcher -->
      <div class="flex gap-1.5 px-4 py-2.5 bg-slate-900/70 border-b border-white/8 overflow-x-auto">
        {#each guideIds as id}
          <button
            type="button"
            onclick={() => onSelect(id)}
            class={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 transition cursor-pointer ${
              id === activeId
                ? 'bg-white text-slate-950 shadow-sm'
                : 'bg-white/6 text-slate-300 hover:bg-white/12'
            }`}
          >
            {MANEUVER_GUIDES[id].title.split('(')[0].trim()}
          </button>
        {/each}
      </div>

      <div class="p-4 sm:p-5 space-y-3.5 overflow-y-auto custom-scroll">
        <!-- Realistic Textured Asphalt Stage -->
        <svg
          viewBox="0 0 320 200"
          class="w-full h-52 sm:h-60 rounded-2xl bg-[#1f2937] border border-white/10 shadow-inner"
        >
          <defs>
            <linearGradient id="asphaltGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#273242" />
              <stop offset="100%" stop-color="#1e2736" />
            </linearGradient>
            <linearGradient id="maneuverCarBody" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#cbd5e1" />
              <stop offset="28%" stop-color="#ffffff" />
              <stop offset="72%" stop-color="#f1f5f9" />
              <stop offset="100%" stop-color="#94a3b8" />
            </linearGradient>
          </defs>

          <rect x="0" y="0" width="320" height="200" fill="url(#asphaltGrad)" />

          {#if guide.id === 'reverse-park'}
            {#each [50, 104, 158, 212, 266] as x}
              <line x1={x} y1="104" x2={x} y2="188" stroke="#f8fafc" stroke-width="2.5" opacity="0.9" />
            {/each}
            <line x1="50" y1="188" x2="266" y2="188" stroke="#f8fafc" stroke-width="3" />
            <rect x="132" y="106" width="52" height="80" fill="#10b981" opacity="0.16" />
            <rect x="64" y="120" width="30" height="54" rx="7" fill="#475569" stroke="#64748b" stroke-width="1" />
            <rect x="224" y="120" width="30" height="54" rx="7" fill="#475569" stroke="#64748b" stroke-width="1" />
          {:else}
            <!-- Realistic Concrete Curb + Sidewalk -->
            <rect x="0" y="162" width="320" height="38" fill="#64748b" />
            <rect x="0" y="162" width="320" height="5" fill="#cbd5e1" />
            <line x1="0" y1="167" x2="320" y2="167" stroke="#334155" stroke-width="1.5" />
            <line x1="0" y1="90" x2="320" y2="90" stroke="#facc15" stroke-width="2.2" stroke-dasharray="14 10" opacity="0.72" />

            {#if guide.id === 'parallel-park'}
              <rect x="198" y="129" width="68" height="28" rx="8" fill="#475569" stroke="#94a3b8" stroke-width="1.2" />
              <rect x="234" y="133" width="12" height="20" rx="2" fill="#0f172a" />
              <rect x="74" y="128" width="72" height="30" rx="7" fill="#10b981" opacity="0.14" stroke="#34d399" stroke-dasharray="5 4" />
            {/if}
            {#if guide.id === 'uphill-park'}
              <text x="18" y="54" fill="#fbbf24" font-size="9.5" font-weight="800" letter-spacing="0.06em">
                UPHILL SLOPE ↗
              </text>
              <text x="160" y="185" text-anchor="middle" fill="#f1f5f9" font-size="8.5" font-weight="800" letter-spacing="0.05em">
                CONCRETE CURB (≤30 cm)
              </text>
            {/if}
            {#if guide.id === 'three-point-turn'}
              <rect x="0" y="0" width="320" height="22" fill="#64748b" />
              <rect x="0" y="18" width="320" height="4" fill="#cbd5e1" />
            {/if}
          {/if}

          <!-- Sculpted Realistic Animated Vehicle with Steerable Front Tires -->
          <g
            style={`transform: translate(${step.carX}px, ${step.carY}px) rotate(${step.carAngleDeg}deg); transition: transform 700ms cubic-bezier(0.22, 1, 0.36, 1);`}
          >
            <!-- Ground Shadow -->
            <ellipse cx="0" cy="2" rx="34" ry="15" fill="rgba(2, 6, 23, 0.45)" />
            <!-- Rear Tires -->
            <rect x="-24" y="-14.5" width="11" height="4.5" rx="2" fill="#090d16" />
            <rect x="-24" y="10" width="11" height="4.5" rx="2" fill="#090d16" />
            <!-- Steerable Front Tires (Bright Emerald Highlight so Wheel Direction is Unmistakable!) -->
            <rect
              x="12"
              y="-16"
              width="12"
              height="5"
              rx="2"
              fill="#34d399"
              stroke="#064e3b"
              stroke-width="0.8"
              style={`transform-box: fill-box; transform-origin: center; transform: rotate(${step.wheelAngleDeg}deg); transition: transform 450ms ease;`}
            />
            <rect
              x="12"
              y="11"
              width="12"
              height="5"
              rx="2"
              fill="#34d399"
              stroke="#064e3b"
              stroke-width="0.8"
              style={`transform-box: fill-box; transform-origin: center; transform: rotate(${step.wheelAngleDeg}deg); transition: transform 450ms ease;`}
            />
            <!-- Sculpted Sedan Silhouette -->
            <rect x="-31" y="-12.5" width="62" height="25" rx="8" fill="url(#maneuverCarBody)" stroke="#475569" stroke-width="1" />
            <!-- Windshield & Rear Glass -->
            <path d="M5 -9.5 Q12 -10 15 -8.5 L15 8.5 Q12 10 5 9.5 Z" fill="#0f172a" />
            <path d="M-21 -8.5 L-13 -9.5 L-13 9.5 L-21 8.5 Z" fill="#0f172a" />
            <rect x="-11" y="-8" width="14" height="16" rx="3" fill="#e2e8f0" />
            <!-- Reverse vision cone when in R -->
            {#if step.gear === 'R'}
              <path d="M-31 0 L-72 -24 L-72 24 Z" fill="#38bdf8" opacity="0.16" />
            {/if}
            {#if step.signal === 'right'}
              <circle cx="28" cy="10" r="4" fill="#f59e0b" class="animate-signal" />
            {:else if step.signal === 'left'}
              <circle cx="28" cy="-10" r="4" fill="#f59e0b" class="animate-signal" />
            {/if}
          </g>

          <!-- Crisp Floating Pill Callout -->
          <rect x="12" y="10" width="188" height="24" rx="12" fill="rgba(2, 6, 23, 0.82)" stroke="rgba(255,255,255,0.14)" />
          <text x="106" y="25.5" text-anchor="middle" fill="#6ee7b7" font-size="9.5" font-weight="700">
            {step.callout}
          </text>
        </svg>

        <!-- Live Automotive Steering Wheel + Gear + Signal Strip -->
        <div class="grid grid-cols-3 gap-2.5">
          <div class="rounded-2xl bg-white/5 border border-white/10 py-2.5 px-3 flex flex-col items-center justify-center">
            <span class="text-[9.5px] text-slate-400 uppercase font-bold tracking-wider">Steering</span>
            <div class="flex items-center gap-2 mt-1">
              <svg
                viewBox="0 0 24 24"
                class="w-6 h-6 text-emerald-400"
                style={`transform: rotate(${step.wheelAngleDeg * 5}deg); transition: transform 450ms ease;`}
              >
                <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2" />
                <circle cx="12" cy="12" r="2" fill="currentColor" />
                <line x1="12" y1="14" x2="12" y2="21" stroke="currentColor" stroke-width="2" />
                <line x1="3.8" y1="10.5" x2="10" y2="11.5" stroke="currentColor" stroke-width="2" />
                <line x1="20.2" y1="10.5" x2="14" y2="11.5" stroke="currentColor" stroke-width="2" />
              </svg>
              <span class="text-xs font-mono-num font-black text-white">
                {step.wheelAngleDeg < 0 ? 'LEFT' : step.wheelAngleDeg > 0 ? 'RIGHT' : 'CENTER'}
              </span>
            </div>
          </div>

          <div class="rounded-2xl bg-white/5 border border-white/10 py-2.5 px-3 flex flex-col items-center justify-center">
            <span class="text-[9.5px] text-slate-400 uppercase font-bold tracking-wider">Gear</span>
            <span class="text-base font-mono-num font-black text-emerald-300 mt-1">{step.gear}</span>
          </div>

          <div class="rounded-2xl bg-white/5 border border-white/10 py-2.5 px-3 flex flex-col items-center justify-center">
            <span class="text-[9.5px] text-slate-400 uppercase font-bold tracking-wider">Signal</span>
            <span class="text-sm font-mono-num font-black text-amber-300 mt-1 uppercase">
              {step.signal}
            </span>
          </div>
        </div>

        <div class="rounded-2xl bg-white/6 border border-white/10 p-3.5">
          <div class="text-sm font-bold text-white">{step.title}</div>
          <p class="text-xs text-slate-300 leading-relaxed mt-1">{step.action}</p>
        </div>

        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            onclick={() => {
              autoPlay = false
              stepIdx = (stepIdx - 1 + guide.steps.length) % guide.steps.length
            }}
            class="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-white/8 hover:bg-white/14 text-xs font-bold cursor-pointer"
          >
            <ChevronLeft class="w-4 h-4" />
            Prev
          </button>

          <button
            type="button"
            onclick={() => (autoPlay = !autoPlay)}
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
          >
            {#if autoPlay}
              <Pause class="w-3.5 h-3.5 fill-current" />
              Pause
            {:else}
              <Play class="w-3.5 h-3.5 fill-current" />
              Auto-Step
            {/if}
          </button>

          <button
            type="button"
            onclick={() => {
              autoPlay = false
              stepIdx = (stepIdx + 1) % guide.steps.length
            }}
            class="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-white/8 hover:bg-white/14 text-xs font-bold cursor-pointer"
          >
            Next
            <ChevronRight class="w-4 h-4" />
          </button>
        </div>

        <div class="rounded-2xl bg-red-500/12 border border-red-500/30 px-3.5 py-2.5 flex items-start gap-2.5">
          <AlertTriangle class="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <p class="text-[11.5px] text-red-200 leading-snug">
            <strong class="text-red-300">Auto-Fail Trap:</strong> {guide.autoFailRule}
          </p>
        </div>
      </div>
    </div>
  </div>
{/if}
