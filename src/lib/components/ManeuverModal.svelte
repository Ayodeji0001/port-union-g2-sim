<script lang="ts">
  import {
    Dialog,
    DialogBackdrop,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
  } from '@ui-sdk/svelte/dialog'
  import { Tabs, TabsList, TabsTab } from '@ui-sdk/svelte/tabs'
  import { AlertTriangle, ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-svelte'
  import { MANEUVER_GUIDES } from '$lib/data/maneuvers'
  import type { ManeuverGuideId, MapTheme } from '$lib/domain/schema'

  interface Props {
    activeId: ManeuverGuideId | null
    mapTheme: MapTheme
    onSelect: (id: ManeuverGuideId) => void
    onClose: () => void
  }

  let { activeId, mapTheme, onSelect, onClose }: Props = $props()

  const isDark = $derived(mapTheme === 'night')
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
  <Dialog
    open={true}
    onOpenChange={(next) => {
      if (!next) onClose()
    }}
  >
    <DialogBackdrop class="bg-black/50 backdrop-blur-md" />
    <DialogContent
      data-testid="maneuver-modal"
      class={`fixed inset-0 m-auto z-50 w-[min(36rem,calc(100%-1.5rem))] h-fit max-h-[92dvh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col outline-none backdrop-blur-2xl ${
        isDark
          ? 'bg-[#111113]/96 text-white border-white/[0.09]'
          : 'bg-white/96 text-neutral-950 border-black/[0.08]'
      }`}
    >
      <div
        class={`flex items-center justify-between px-5 py-4 border-b ${
          isDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
        }`}
      >
        <div class="min-w-0">
          <div class="flex items-center gap-2 text-[11.5px]">
            <span class={isDark ? 'text-white/45' : 'text-neutral-500'}>Maneuver Studio</span>
            <span class={isDark ? 'text-white/25' : 'text-neutral-300'}>·</span>
            <span class={`font-mono-num ${isDark ? 'text-white/55' : 'text-neutral-500'}`}>
              Step {stepIdx + 1} / {guide.steps.length}
            </span>
          </div>
          <DialogTitle class="text-[16px] font-medium tracking-[-0.015em] truncate mt-0.5">
            {guide.title}
          </DialogTitle>
          <DialogDescription class={`text-[12px] truncate ${isDark ? 'text-white/45' : 'text-neutral-500'}`}>
            {guide.portUnionSpot}
          </DialogDescription>
        </div>
        <DialogClose
          aria-label="Close maneuver guide"
          class={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition ${
            isDark
              ? 'hover:bg-white/[0.08] text-white/50 hover:text-white'
              : 'hover:bg-black/[0.05] text-neutral-400 hover:text-neutral-950'
          }`}
        >
          <X class="w-4 h-4 stroke-[1.75]" />
        </DialogClose>
      </div>

      <!-- Accessible Keyboard-Navigable Maneuver Switcher -->
      <Tabs
        value={activeId}
        onValueChange={(next) => {
          if (next) onSelect(next as ManeuverGuideId)
        }}
        loop={true}
      >
        <TabsList
          aria-label="G2 Maneuver Guides"
          class={`flex gap-1 px-4 py-2.5 border-b overflow-x-auto ${
            isDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
          }`}
        >
          {#each guideIds as id}
            <TabsTab
              value={id}
              class={`px-3 py-1.5 rounded-xl text-[12px] shrink-0 transition cursor-pointer outline-none ${
                id === activeId
                  ? isDark
                    ? 'bg-white text-neutral-950 font-medium'
                    : 'bg-neutral-950 text-white font-medium'
                  : isDark
                    ? 'text-white/55 hover:text-white hover:bg-white/[0.06]'
                    : 'text-neutral-500 hover:text-neutral-950 hover:bg-black/[0.04]'
              }`}
            >
              {MANEUVER_GUIDES[id].title.split('(')[0].trim()}
            </TabsTab>
          {/each}
        </TabsList>
      </Tabs>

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

        <!-- Live Steering Wheel + Gear + Signal Strip -->
        <div class="grid grid-cols-3 gap-2.5">
          <div
            class={`rounded-xl border py-2.5 px-3 flex flex-col items-center justify-center ${
              isDark ? 'bg-white/[0.03] border-white/[0.07]' : 'bg-black/[0.02] border-black/[0.06]'
            }`}
          >
            <span class={`text-[11px] ${isDark ? 'text-white/45' : 'text-neutral-500'}`}>
              Steering
            </span>
            <div class="flex items-center gap-2 mt-1">
              <svg
                viewBox="0 0 24 24"
                class={`w-5 h-5 ${isDark ? 'text-white/85' : 'text-neutral-900'}`}
                style={`transform: rotate(${step.wheelAngleDeg * 5}deg); transition: transform 450ms ease;`}
              >
                <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8" />
                <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                <line x1="12" y1="13.8" x2="12" y2="21" stroke="currentColor" stroke-width="1.8" />
                <line x1="3.8" y1="10.5" x2="10.2" y2="11.5" stroke="currentColor" stroke-width="1.8" />
                <line x1="20.2" y1="10.5" x2="13.8" y2="11.5" stroke="currentColor" stroke-width="1.8" />
              </svg>
              <span class="text-[12.5px] font-medium">
                {step.wheelAngleDeg < 0 ? 'Left' : step.wheelAngleDeg > 0 ? 'Right' : 'Center'}
              </span>
            </div>
          </div>

          <div
            class={`rounded-xl border py-2.5 px-3 flex flex-col items-center justify-center ${
              isDark ? 'bg-white/[0.03] border-white/[0.07]' : 'bg-black/[0.02] border-black/[0.06]'
            }`}
          >
            <span class={`text-[11px] ${isDark ? 'text-white/45' : 'text-neutral-500'}`}>
              Gear
            </span>
            <span class="text-[15px] font-mono-num font-medium mt-1">{step.gear}</span>
          </div>

          <div
            class={`rounded-xl border py-2.5 px-3 flex flex-col items-center justify-center ${
              isDark ? 'bg-white/[0.03] border-white/[0.07]' : 'bg-black/[0.02] border-black/[0.06]'
            }`}
          >
            <span class={`text-[11px] ${isDark ? 'text-white/45' : 'text-neutral-500'}`}>
              Signal
            </span>
            <span class="text-[13px] font-medium text-amber-500 mt-1 capitalize">
              {step.signal}
            </span>
          </div>
        </div>

        <div
          class={`rounded-xl border p-3.5 ${
            isDark ? 'bg-white/[0.03] border-white/[0.07]' : 'bg-black/[0.02] border-black/[0.06]'
          }`}
        >
          <div class="text-[13.5px] font-medium tracking-[-0.01em]">{step.title}</div>
          <p class={`text-[12.5px] leading-relaxed mt-1 ${isDark ? 'text-white/60' : 'text-neutral-600'}`}>
            {step.action}
          </p>
        </div>

        <div class="flex items-center justify-between gap-2">
          <button
            type="button"
            onclick={() => {
              autoPlay = false
              stepIdx = (stepIdx - 1 + guide.steps.length) % guide.steps.length
            }}
            class={`inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-[12.5px] font-medium cursor-pointer border transition ${
              isDark
                ? 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08] text-white/80'
                : 'bg-white hover:bg-black/[0.04] border-black/[0.08] text-neutral-700'
            }`}
          >
            <ChevronLeft class="w-4 h-4 stroke-[1.75]" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            onclick={() => (autoPlay = !autoPlay)}
            class={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[12.5px] font-medium cursor-pointer transition ${
              isDark
                ? 'bg-white hover:bg-neutral-200 text-neutral-950'
                : 'bg-neutral-950 hover:bg-neutral-800 text-white'
            }`}
          >
            {#if autoPlay}
              <Pause class="w-3.5 h-3.5 fill-current" />
              <span>Pause</span>
            {:else}
              <Play class="w-3.5 h-3.5 fill-current" />
              <span>Auto-Step</span>
            {/if}
          </button>

          <button
            type="button"
            onclick={() => {
              autoPlay = false
              stepIdx = (stepIdx + 1) % guide.steps.length
            }}
            class={`inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-[12.5px] font-medium cursor-pointer border transition ${
              isDark
                ? 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08] text-white/80'
                : 'bg-white hover:bg-black/[0.04] border-black/[0.08] text-neutral-700'
            }`}
          >
            <span>Next</span>
            <ChevronRight class="w-4 h-4 stroke-[1.75]" />
          </button>
        </div>

        <div
          class={`rounded-xl border px-3.5 py-2.5 flex items-start gap-2.5 ${
            isDark
              ? 'bg-red-500/[0.08] border-red-500/20 text-red-200/90'
              : 'bg-red-50/80 border-red-500/20 text-red-900'
          }`}
        >
          <AlertTriangle class="w-4 h-4 text-red-500 stroke-[1.75] shrink-0 mt-0.5" />
          <p class="text-[12px] leading-relaxed">
            <span class="font-medium">Auto-Fail Trap:</span> {guide.autoFailRule}
          </p>
        </div>
      </div>
    </DialogContent>
  </Dialog>
{/if}
