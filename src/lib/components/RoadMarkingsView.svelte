<script lang="ts">
  import {
    Dialog,
    DialogBackdrop,
    DialogClose,
    DialogContent,
    DialogTitle,
  } from '@ui-sdk/svelte/dialog'
  import { AlertTriangle, CheckCircle2, Eye, Maximize2, Satellite, X } from 'lucide-svelte'
  import type { MapTheme, RouteCheckpoint } from '$lib/domain/schema'
  import type { SimFrame } from '$lib/engine/simulation'

  interface Props {
    checkpoint: RouteCheckpoint
    frame: SimFrame
    expanded: boolean
    mapTheme?: MapTheme
    onSwitchToSatellite?: () => void
    onToggleExpand: () => void
  }

  let {
    checkpoint,
    frame,
    expanded,
    mapTheme = 'day',
    onSwitchToSatellite,
    onToggleExpand,
  }: Props = $props()
  let showMistake = $state(true)

  const scene = $derived(checkpoint.laneScene)
  const isDark = $derived(mapTheme !== 'day')
</script>

{#snippet roadDiagram(sizeClass: string)}
  <svg
    viewBox="0 0 320 190"
    class={`${sizeClass} w-full rounded-xl bg-slate-800 border border-slate-700/80 shadow-inner`}
    role="img"
    aria-label={`Ontario road markings diagram for ${checkpoint.instruction}`}
  >
    <!-- Grass / sidewalk verge -->
    <rect x="0" y="0" width="320" height="190" fill="#1e293b" />

    {#if scene === 'arterial-right-lane' || scene === 'arterial-lane-change'}
      <!-- 4-lane Ontario Arterial Road (Sheppard Ave E / Kingston Rd) -->
      <rect x="52" y="0" width="216" height="190" fill="#334155" />
      <!-- Curb edges -->
      <line x1="54" y1="0" x2="54" y2="190" stroke="#f8fafc" stroke-width="2.5" />
      <line x1="266" y1="0" x2="266" y2="190" stroke="#f8fafc" stroke-width="2.5" />
      <!-- Double Yellow Centerline -->
      <line x1="158" y1="0" x2="158" y2="190" stroke="#facc15" stroke-width="2.5" />
      <line x1="162" y1="0" x2="162" y2="190" stroke="#facc15" stroke-width="2.5" />
      <!-- Dashed White Lane Dividers -->
      <line x1="106" y1="0" x2="106" y2="190" stroke="#e2e8f0" stroke-width="2" stroke-dasharray="10 10" />
      <line x1="214" y1="0" x2="214" y2="190" stroke="#e2e8f0" stroke-width="2" stroke-dasharray="10 10" />

      <!-- Painted Road Arrows (Our direction: northbound/up on right half) -->
      <text x="187" y="168" text-anchor="middle" fill="#cbd5e1" font-size="14" font-weight="700">↑</text>
      <text x="240" y="168" text-anchor="middle" fill="#cbd5e1" font-size="14" font-weight="700">↑</text>
      <text x="80" y="34" text-anchor="middle" fill="#94a3b8" font-size="13" opacity="0.6">↓</text>
      <text x="132" y="34" text-anchor="middle" fill="#94a3b8" font-size="13" opacity="0.6">↓</text>

      {#if scene === 'arterial-right-lane'}
        <!-- Green Ideal Driving Lane Highlight -->
        <rect x="216" y="0" width="48" height="190" fill="#10b981" opacity="0.16" />
        <path
          d="M240 165 L240 28"
          fill="none"
          stroke="#34d399"
          stroke-width="3.5"
          stroke-dasharray="8 6"
          class="animate-dash-flow"
        />
        <!-- TTC Bus ahead in right lane with 3s safe gap -->
        <rect x="228" y="16" width="24" height="44" rx="4" fill="#dc2626" stroke="#fecaca" stroke-width="1.5" />
        <text x="240" y="42" text-anchor="middle" fill="#ffffff" font-size="7.5" font-weight="800">TTC</text>
        <line x1="224" y1="68" x2="256" y2="68" stroke="#34d399" stroke-width="1.5" stroke-dasharray="3 3" />
        <text x="292" y="88" text-anchor="middle" fill="#34d399" font-size="8" font-weight="700">3s GAP</text>

        <!-- Ideal Car centered in RIGHT lane -->
        <g transform="translate(240, 126)">
          <rect x="-11" y="-20" width="22" height="40" rx="6" fill="#ffffff" stroke="#1a73e8" stroke-width="2" />
          <rect x="-8" y="-11" width="16" height="9" rx="2" fill="#1e293b" />
        </g>
        <text x="293" y="128" text-anchor="middle" fill="#6ee7b7" font-size="8" font-weight="700">RIGHT</text>
        <text x="293" y="139" text-anchor="middle" fill="#6ee7b7" font-size="8" font-weight="700">LANE</text>
        <text x="293" y="152" text-anchor="middle" fill="#e2e8f0" font-size="8" font-weight="700">60 km/h</text>

        {#if showMistake}
          <text x="187" y="96" text-anchor="middle" fill="#f87171" font-size="8" font-weight="700">✗ Left-lane</text>
          <text x="187" y="106" text-anchor="middle" fill="#f87171" font-size="8" font-weight="700">camping</text>
        {/if}
      {:else}
        <!-- Arterial Lane Change: Accelerate to 60 -> M-S-B Left -> Return Right -->
        <path
          d="M240 174 L240 132 C240 108 187 104 187 82 C187 58 240 52 240 24"
          fill="none"
          stroke="#34d399"
          stroke-width="3.5"
          stroke-dasharray="8 6"
          class="animate-dash-flow"
        />
        <!-- Blind spot scan cone -->
        <path d="M230 120 L184 102 L184 138 Z" fill="#f59e0b" opacity="0.22" />
        <!-- Ideal Car gliding cleanly across dashed white line -->
        <g transform="translate(214, 106) rotate(-18)">
          <rect x="-11" y="-20" width="22" height="40" rx="6" fill="#ffffff" stroke="#1a73e8" stroke-width="2" />
          <rect x="-8" y="-11" width="16" height="9" rx="2" fill="#1e293b" />
          <circle cx="-10" cy="-16" r="3" fill="#f59e0b" class="animate-signal" />
        </g>
        <rect x="6" y="18" width="44" height="36" rx="6" fill="#0f172a" stroke="#34d399" stroke-width="1" />
        <text x="28" y="33" text-anchor="middle" fill="#34d399" font-size="9" font-weight="800">60</text>
        <text x="28" y="45" text-anchor="middle" fill="#cbd5e1" font-size="7">KEEP SPD</text>
        <text x="294" y="34" text-anchor="middle" fill="#6ee7b7" font-size="7.5" font-weight="700">RETURN</text>
        <text x="294" y="44" text-anchor="middle" fill="#6ee7b7" font-size="7.5" font-weight="700">RIGHT</text>
        <text x="294" y="114" text-anchor="middle" fill="#fbbf24" font-size="7.5" font-weight="700">M→S→B</text>
        {#if showMistake}
          <text x="187" y="152" text-anchor="middle" fill="#f87171" font-size="7.5" font-weight="700">✗ Don't brake</text>
          <text x="187" y="162" text-anchor="middle" fill="#f87171" font-size="7.5" font-weight="700">while shifting</text>
        {/if}
      {/if}

    {:else if scene === 'stop-right-turn' || scene === 'stop-left-turn'}
      <!-- Intersection with Painted White STOP Bar & Crosswalk -->
      <rect x="96" y="0" width="128" height="190" fill="#334155" />
      <rect x="0" y="38" width="320" height="82" fill="#334155" />
      <!-- Centerlines -->
      <line x1="160" y1="120" x2="160" y2="190" stroke="#facc15" stroke-width="2.5" />
      <line x1="0" y1="79" x2="96" y2="79" stroke="#facc15" stroke-width="2.5" />
      <line x1="224" y1="79" x2="320" y2="79" stroke="#facc15" stroke-width="2.5" />
      <!-- Painted Zebra Crosswalk -->
      {#each [108, 124, 140, 156, 172, 188, 204] as cx}
        <rect x={cx} y="122" width="8" height="16" fill="#f8fafc" opacity="0.88" />
      {/each}
      <!-- BOLD White STOP Bar -->
      <line x1="162" y1="145" x2="220" y2="145" stroke="#ffffff" stroke-width="4.5" />
      <!-- STOP Octagon -->
      <polygon points="234,136 244,136 250,142 250,152 244,158 234,158 228,152 228,142" fill="#dc2626" stroke="#ffffff" stroke-width="1.5" />
      <text x="239" y="150" text-anchor="middle" fill="#ffffff" font-size="6.5" font-weight="800">STOP</text>

      {#if scene === 'stop-right-turn'}
        <!-- Tight Right Turn into RIGHTMOST Lane -->
        <path
          d="M192 178 L192 146 Q192 100 245 100 L312 100"
          fill="none"
          stroke="#34d399"
          stroke-width="3.5"
          stroke-dasharray="7 5"
          class="animate-dash-flow"
        />
        {#if showMistake}
          <!-- Common Fail: Wide swing across yellow centerline -->
          <path
            d="M192 146 Q200 62 296 62"
            fill="none"
            stroke="#f87171"
            stroke-width="2.2"
            stroke-dasharray="4 4"
            opacity="0.85"
          />
          <text x="268" y="54" text-anchor="middle" fill="#f87171" font-size="7.5" font-weight="700">✗ Wide swing</text>
        {/if}
        <text x="275" y="114" text-anchor="middle" fill="#6ee7b7" font-size="7.5" font-weight="700">RIGHT LANE ✓</text>
      {:else}
        <!-- Clean 90° Left Turn into right-hand westbound lane -->
        <path
          d="M192 178 L192 146 Q192 59 112 59 L12 59"
          fill="none"
          stroke="#34d399"
          stroke-width="3.5"
          stroke-dasharray="7 5"
          class="animate-dash-flow"
        />
        {#if showMistake}
          <!-- Common Fail: Cutting across yellow centerline -->
          <path
            d="M192 146 Q135 120 20 98"
            fill="none"
            stroke="#f87171"
            stroke-width="2.2"
            stroke-dasharray="4 4"
            opacity="0.85"
          />
          <text x="54" y="112" text-anchor="middle" fill="#f87171" font-size="7.5" font-weight="700">✗ Cutting corner</text>
        {/if}
        <text x="52" y="50" text-anchor="middle" fill="#6ee7b7" font-size="7.5" font-weight="700">CLEAN 90° ARC ✓</text>
      {/if}

      <!-- Car stopped cleanly BEHIND the painted STOP bar -->
      <g transform="translate(192, 168)">
        <rect x="-11" y="-19" width="22" height="38" rx="6" fill="#ffffff" stroke="#1a73e8" stroke-width="2" />
        <rect x="-8" y="-10" width="16" height="8" rx="2" fill="#1e293b" />
        {#if scene === 'stop-right-turn'}
          <circle cx="10" cy="-15" r="3" fill="#f59e0b" class="animate-signal" />
        {:else}
          <circle cx="-10" cy="-15" r="3" fill="#f59e0b" class="animate-signal" />
        {/if}
      </g>
      <text x="275" y="172" text-anchor="middle" fill="#ffffff" font-size="7.5" font-weight="700">3s FULL STOP</text>
      <text x="275" y="182" text-anchor="middle" fill="#94a3b8" font-size="7">Behind white bar</text>

    {:else if scene === 'uphill-park'}
      <!-- Durness Ave Uphill Curb Parking -->
      <rect x="0" y="28" width="320" height="128" fill="#334155" />
      <rect x="0" y="156" width="320" height="34" fill="#475569" />
      <line x1="0" y1="156" x2="320" y2="156" stroke="#f8fafc" stroke-width="3.5" />
      <line x1="0" y1="92" x2="320" y2="92" stroke="#facc15" stroke-width="2" stroke-dasharray="12 10" opacity="0.65" />

      <!-- Uphill Grade Arrows -->
      <text x="48" y="64" fill="#fbbf24" font-size="10" font-weight="800">UPHILL GRADE ↗</text>
      <text x="242" y="176" text-anchor="middle" fill="#cbd5e1" font-size="8.5" font-weight="700">CONCRETE CURB (≤30 cm)</text>

      <!-- Parked car with front wheels visibly angled HARD LEFT (-34 deg) -->
      <g transform="translate(168, 134)">
        <!-- Rear wheels straight -->
        <rect x="-26" y="-14" width="10" height="4" rx="1.5" fill="#0f172a" />
        <rect x="-26" y="10" width="10" height="4" rx="1.5" fill="#0f172a" />
        <!-- Front wheels turned HARD LEFT (upward away from curb) -->
        <rect x="14" y="-16" width="11" height="4.5" rx="1.5" fill="#34d399" transform="rotate(-34 19 -14)" />
        <rect x="14" y="11" width="11" height="4.5" rx="1.5" fill="#34d399" transform="rotate(-34 19 13)" />
        <!-- Car Body -->
        <rect x="-32" y="-12" width="64" height="24" rx="7" fill="#ffffff" stroke="#10b981" stroke-width="2" />
        <rect x="4" y="-9" width="11" height="18" rx="2" fill="#1e293b" />
      </g>
      <path d="M196 114 L224 92" stroke="#34d399" stroke-width="2.5" marker-end="url(#arrowGreen)" />
      <text x="252" y="84" text-anchor="middle" fill="#34d399" font-size="8.5" font-weight="800">WHEELS LEFT ↖</text>
      <text x="252" y="96" text-anchor="middle" fill="#cbd5e1" font-size="7.5">Away from curb + P + E-Brake</text>

    {:else if scene === 'parallel-park'}
      <!-- Parallel Parking Road Markings -->
      <rect x="0" y="24" width="320" height="132" fill="#334155" />
      <rect x="0" y="156" width="320" height="34" fill="#475569" />
      <line x1="0" y1="156" x2="320" y2="156" stroke="#f8fafc" stroke-width="3.5" />
      <line x1="0" y1="90" x2="320" y2="90" stroke="#facc15" stroke-width="2" stroke-dasharray="10 10" opacity="0.6" />

      <!-- Target Parked Car -->
      <rect x="206" y="124" width="68" height="26" rx="7" fill="#64748b" stroke="#cbd5e1" stroke-width="1.5" />
      <text x="240" y="140" text-anchor="middle" fill="#ffffff" font-size="8" font-weight="700">PARKED CAR</text>

      <!-- Target Curb Box -->
      <rect x="78" y="123" width="76" height="29" rx="6" fill="#10b981" opacity="0.18" stroke="#34d399" stroke-width="1.5" stroke-dasharray="5 4" />
      <text x="116" y="175" text-anchor="middle" fill="#6ee7b7" font-size="8" font-weight="700">FINAL BOX · ≤30 cm FROM CURB</text>

      <!-- 45-degree Reverse S-Curve -->
      <path
        d="M236 86 C190 86 176 138 116 138"
        fill="none"
        stroke="#34d399"
        stroke-width="3"
        stroke-dasharray="6 4"
        class="animate-dash-flow"
      />
      <!-- Reversing Car at 45° -->
      <g transform="translate(174, 114) rotate(-32)">
        <rect x="-26" y="-11" width="52" height="22" rx="6" fill="#ffffff" stroke="#1a73e8" stroke-width="2" />
        <rect x="6" y="-8" width="9" height="16" rx="2" fill="#1e293b" />
        <circle cx="24" cy="9" r="3" fill="#f59e0b" class="animate-signal" />
      </g>
      <text x="112" y="54" text-anchor="middle" fill="#fbbf24" font-size="8.5" font-weight="800">LOOK OUT REAR WINDOW</text>
      <text x="112" y="66" text-anchor="middle" fill="#cbd5e1" font-size="7.5">45° angle · never hit curb</text>

    {:else if scene === 'three-point-turn'}
      <!-- Three-Point Turn Markings -->
      <rect x="0" y="28" width="320" height="132" fill="#334155" />
      <line x1="0" y1="28" x2="320" y2="28" stroke="#f8fafc" stroke-width="3" />
      <line x1="0" y1="160" x2="320" y2="160" stroke="#f8fafc" stroke-width="3" />
      <line x1="0" y1="94" x2="320" y2="94" stroke="#facc15" stroke-width="2" stroke-dasharray="10 10" opacity="0.55" />

      <!-- Leg 1: Forward Left -->
      <path d="M68 140 Q120 132 146 48" fill="none" stroke="#34d399" stroke-width="3" stroke-dasharray="6 4" />
      <!-- Leg 2: Reverse Right -->
      <path d="M146 48 Q182 96 226 142" fill="none" stroke="#fbbf24" stroke-width="3" stroke-dasharray="6 4" />
      <!-- Leg 3: Drive Out -->
      <path d="M226 142 Q176 74 44 60" fill="none" stroke="#38bdf8" stroke-width="3" stroke-dasharray="6 4" />

      <circle cx="96" cy="126" r="10" fill="#10b981" />
      <text x="96" y="130" text-anchor="middle" fill="#0f172a" font-size="10" font-weight="800">1</text>
      <circle cx="194" cy="108" r="10" fill="#fbbf24" />
      <text x="194" y="112" text-anchor="middle" fill="#0f172a" font-size="10" font-weight="800">2</text>
      <circle cx="88" cy="60" r="10" fill="#38bdf8" />
      <text x="88" y="64" text-anchor="middle" fill="#0f172a" font-size="10" font-weight="800">3</text>

      <text x="256" y="56" text-anchor="middle" fill="#f8fafc" font-size="8" font-weight="700">360° CHECK</text>
      <text x="256" y="67" text-anchor="middle" fill="#cbd5e1" font-size="7.5">Every gear change</text>

    {:else if scene === 'left-turn-yield'}
      <!-- Left Turn Yield into 91 Rylander Plaza -->
      <rect x="88" y="0" width="144" height="190" fill="#334155" />
      <rect x="0" y="48" width="90" height="72" fill="#334155" />
      <line x1="160" y1="0" x2="160" y2="190" stroke="#facc15" stroke-width="2.5" />
      <!-- Oncoming Car -->
      <g transform="translate(124, 34)">
        <rect x="-11" y="-18" width="22" height="36" rx="6" fill="#64748b" stroke="#cbd5e1" stroke-width="1.5" />
      </g>
      <path d="M124 58 L124 128" stroke="#f87171" stroke-width="2.5" stroke-dasharray="5 5" />
      <text x="124" y="144" text-anchor="middle" fill="#fca5a5" font-size="7.5" font-weight="700">YIELD</text>

      <!-- Ideal Left Turn Arc -->
      <path
        d="M192 152 Q192 84 102 84 L20 84"
        fill="none"
        stroke="#34d399"
        stroke-width="3.5"
        stroke-dasharray="7 5"
        class="animate-dash-flow"
      />
      <!-- Waiting Car with Front Wheels STRAIGHT -->
      <g transform="translate(192, 134)">
        <rect x="-14" y="-16" width="4" height="10" rx="1.5" fill="#34d399" />
        <rect x="10" y="-16" width="4" height="10" rx="1.5" fill="#34d399" />
        <rect x="-11" y="-20" width="22" height="40" rx="6" fill="#ffffff" stroke="#1a73e8" stroke-width="2" />
        <rect x="-8" y="-11" width="16" height="9" rx="2" fill="#1e293b" />
        <circle cx="-10" cy="-16" r="3" fill="#f59e0b" class="animate-signal" />
      </g>
      <text x="275" y="124" text-anchor="middle" fill="#6ee7b7" font-size="8" font-weight="800">WHEELS</text>
      <text x="275" y="135" text-anchor="middle" fill="#6ee7b7" font-size="8" font-weight="800">STRAIGHT ↑</text>
      <text x="275" y="147" text-anchor="middle" fill="#cbd5e1" font-size="7">While waiting</text>

    {:else if scene === 'plaza-park' || scene === 'plaza-exit'}
      <!-- DriveTest Plaza Parking Bays (91 Rylander Blvd) -->
      <rect x="0" y="0" width="320" height="190" fill="#334155" />
      <!-- Painted White Parking Bay Lines -->
      {#each [48, 104, 160, 216, 272] as bx}
        <line x1={bx} y1="104" x2={bx} y2="182" stroke="#f8fafc" stroke-width="2.5" />
      {/each}
      <line x1="48" y1="182" x2="272" y2="182" stroke="#f8fafc" stroke-width="3" />
      <!-- Target Bay Highlight -->
      <rect x="162" y="106" width="52" height="74" fill="#10b981" opacity="0.2" />
      <!-- Neighboring Parked Cars -->
      <rect x="114" y="118" width="36" height="54" rx="7" fill="#64748b" opacity="0.7" />
      <rect x="226" y="118" width="36" height="54" rx="7" fill="#64748b" opacity="0.7" />
      <!-- Path -->
      <path
        d={scene === 'plaza-exit' ? 'M188 144 Q188 54 62 54' : 'M62 54 Q188 54 188 144'}
        fill="none"
        stroke="#34d399"
        stroke-width="3.5"
        stroke-dasharray="7 5"
        class="animate-dash-flow"
      />
      <!-- Centered Ideal Car -->
      <g transform="translate(188, 144)">
        <rect x="-13" y="-23" width="26" height="46" rx="7" fill="#ffffff" stroke="#10b981" stroke-width="2.2" />
        <rect x="-9" y="-12" width="18" height="10" rx="2" fill="#1e293b" />
      </g>
      <text x="160" y="28" text-anchor="middle" fill="#6ee7b7" font-size="9" font-weight="800">
        {scene === 'plaza-exit' ? 'PLAZA AISLE · 15 km/h MAX · 360° SCAN' : 'CENTERED IN WHITE LINES · P + E-BRAKE'}
      </text>

    {:else}
      <!-- Residential 40 km/h Street (Tideswell / Durness / Vandorf) -->
      <rect x="74" y="0" width="172" height="190" fill="#334155" />
      <line x1="76" y1="0" x2="76" y2="190" stroke="#f8fafc" stroke-width="2.5" />
      <line x1="244" y1="0" x2="244" y2="190" stroke="#f8fafc" stroke-width="2.5" />
      <line x1="160" y1="0" x2="160" y2="190" stroke="#facc15" stroke-width="2" stroke-dasharray="10 10" opacity="0.55" />
      <!-- Parked residential car on curb -->
      <rect x="218" y="34" width="22" height="42" rx="5" fill="#64748b" stroke="#cbd5e1" stroke-width="1.2" />
      <!-- 1m clearance arc -->
      <path
        d="M202 174 L202 110 Q186 78 186 55 Q186 30 202 12"
        fill="none"
        stroke="#34d399"
        stroke-width="3.5"
        stroke-dasharray="7 5"
        class="animate-dash-flow"
      />
      <g transform="translate(198, 132)">
        <rect x="-11" y="-20" width="22" height="40" rx="6" fill="#ffffff" stroke="#1a73e8" stroke-width="2" />
        <rect x="-8" y="-11" width="16" height="9" rx="2" fill="#1e293b" />
      </g>
      <text x="282" y="58" text-anchor="middle" fill="#fbbf24" font-size="8" font-weight="700">1 m BUFFER</text>
      <text x="282" y="132" text-anchor="middle" fill="#6ee7b7" font-size="8.5" font-weight="800">40 km/h</text>
      <text x="282" y="144" text-anchor="middle" fill="#cbd5e1" font-size="7">Stay Right</text>
    {/if}
  </svg>
{/snippet}

{#if expanded}
  <!-- Full Interactive Road Markings Studio Overlay (Accessible Dialog w/ Escape + Backdrop Close) -->
  <Dialog
    open={true}
    onOpenChange={(next) => {
      if (!next) onToggleExpand()
    }}
  >
    <DialogBackdrop class="bg-black/50 backdrop-blur-md" />
    <DialogContent
      data-testid="road-markings-modal"
      class={`fixed inset-0 m-auto z-50 w-[min(36rem,calc(100%-1.5rem))] h-fit max-h-[90dvh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col outline-none backdrop-blur-2xl ${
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
            <span class={isDark ? 'text-white/45' : 'text-neutral-500'}>Road Markings</span>
            <span class={isDark ? 'text-white/25' : 'text-neutral-300'}>·</span>
            <span class={`font-mono-num ${isDark ? 'text-white/55' : 'text-neutral-500'}`}>
              {frame.speedKmh} / {frame.speedLimitKmh} km/h
            </span>
          </div>
          <DialogTitle class="text-[15px] font-medium tracking-[-0.015em] truncate mt-0.5">
            {checkpoint.instruction}
          </DialogTitle>
        </div>
        <DialogClose
          aria-label="Close road markings view"
          class={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition ${
            isDark
              ? 'hover:bg-white/[0.08] text-white/50 hover:text-white'
              : 'hover:bg-black/[0.05] text-neutral-400 hover:text-neutral-950'
          }`}
        >
          <X class="w-4 h-4 stroke-[1.75]" />
        </DialogClose>
      </div>

      <div class="p-5 space-y-3.5 overflow-y-auto custom-scroll">
        {@render roadDiagram('h-52 sm:h-60')}

        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class={`text-[12.5px] ${isDark ? 'text-white/55' : 'text-neutral-500'}`}>
            {checkpoint.street}
          </span>
          <div class="flex items-center gap-1.5">
            {#if onSwitchToSatellite && mapTheme !== 'satellite'}
              <button
                type="button"
                onclick={() => {
                  onSwitchToSatellite()
                  onToggleExpand()
                }}
                class={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium cursor-pointer transition ${
                  isDark
                    ? 'bg-white hover:bg-neutral-200 text-neutral-950'
                    : 'bg-neutral-950 hover:bg-neutral-800 text-white'
                }`}
              >
                <Satellite class="w-3.5 h-3.5 stroke-[1.75]" />
                <span>8 cm Aerial</span>
              </button>
            {/if}
            <button
              type="button"
              onclick={() => (showMistake = !showMistake)}
              class={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium border cursor-pointer transition ${
                showMistake
                  ? isDark
                    ? 'bg-red-500/12 border-red-500/25 text-red-300'
                    : 'bg-red-50 border-red-500/25 text-red-700'
                  : isDark
                    ? 'bg-white/[0.05] border-white/[0.08] text-white/70'
                    : 'bg-black/[0.03] border-black/[0.08] text-neutral-700'
              }`}
            >
              <Eye class="w-3.5 h-3.5 stroke-[1.75]" />
              <span>{showMistake ? 'Fail Traps On' : 'Show Fail Traps'}</span>
            </button>
          </div>
        </div>

        <div class="grid sm:grid-cols-2 gap-2.5">
          <div
            class={`rounded-xl border p-3.5 ${
              isDark
                ? 'bg-emerald-500/[0.07] border-emerald-500/20'
                : 'bg-emerald-50/75 border-emerald-600/20'
            }`}
          >
            <div
              class={`flex items-center gap-1.5 text-[12px] font-medium mb-1 ${
                isDark ? 'text-emerald-300' : 'text-emerald-800'
              }`}
            >
              <CheckCircle2 class="w-3.5 h-3.5 stroke-[1.75] shrink-0" />
              <span>Ideal Lane & Marking Rule</span>
            </div>
            <p class={`text-[12px] leading-relaxed ${isDark ? 'text-white/75' : 'text-neutral-700'}`}>
              {checkpoint.laneRuleSummary}
            </p>
          </div>
          <div
            class={`rounded-xl border p-3.5 ${
              isDark
                ? 'bg-red-500/[0.07] border-red-500/20'
                : 'bg-red-50/75 border-red-500/20'
            }`}
          >
            <div
              class={`flex items-center gap-1.5 text-[12px] font-medium mb-1 ${
                isDark ? 'text-red-300' : 'text-red-800'
              }`}
            >
              <AlertTriangle class="w-3.5 h-3.5 stroke-[1.75] shrink-0" />
              <span>Common Port Union Mistake</span>
            </div>
            <p class={`text-[12px] leading-relaxed ${isDark ? 'text-white/75' : 'text-neutral-700'}`}>
              {checkpoint.laneMistakeNote}
            </p>
          </div>
        </div>
      </div>
    </DialogContent>
  </Dialog>
{:else}
  <!-- Compact Live PIP Lane & Road-Markings Card (Always synced with car) -->
  <button
    type="button"
    data-testid="road-markings-pip"
    onclick={onToggleExpand}
    class={`group text-left w-44 sm:w-56 rounded-xl backdrop-blur-md border shadow-[0_8px_24px_rgba(15,23,42,0.14)] p-2 transition cursor-pointer ${
      isDark
        ? 'bg-[#141922]/94 border-white/10 hover:border-emerald-400/60 text-slate-100'
        : 'bg-[#f8fafc]/95 border-slate-900/12 hover:border-emerald-600/60 text-slate-800'
    }`}
  >
    <div class="flex items-center justify-between mb-1.5 px-0.5">
      <span
        class={`text-[10px] font-bold uppercase tracking-wider ${
          isDark ? 'text-emerald-300' : 'text-emerald-700'
        }`}
      >
        Lane Markings
      </span>
      <span
        class={`inline-flex items-center gap-1 text-[10px] ${
          isDark ? 'text-slate-400 group-hover:text-white' : 'text-slate-500 group-hover:text-slate-900'
        }`}
      >
        Expand
        <Maximize2 class="w-3 h-3" />
      </span>
    </div>
    {@render roadDiagram('h-24 sm:h-28')}
    <p
      class={`mt-1.5 px-0.5 text-[10.5px] leading-snug line-clamp-2 font-medium ${
        isDark ? 'text-slate-200' : 'text-slate-700'
      }`}
    >
      {checkpoint.laneGuidance}
    </p>
  </button>
{/if}
