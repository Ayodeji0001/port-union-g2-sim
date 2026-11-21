<script lang="ts">
  import {
    AlertTriangle,
    CheckCircle2,
    ChevronRight,
    ParkingSquare,
    ShieldCheck,
    X,
  } from 'lucide-svelte'
  import { MANEUVER_GUIDES, PORT_UNION_PASS_TIPS } from '$lib/data/maneuvers'
  import type { G2Route, ManeuverGuideId, QuizAnswerRecord } from '$lib/domain/schema'
  import { formatDistance } from '$lib/engine/geo'

  interface Props {
    route: G2Route
    activeCheckpointId: string
    visitedIds: ReadonlySet<string>
    answeredQuizzes: Readonly<Record<string, QuizAnswerRecord>>
    open: boolean
    onClose: () => void
    onJumpToCheckpoint: (checkpointId: string) => void
    onOpenManeuver: (id: ManeuverGuideId) => void
  }

  let {
    route,
    activeCheckpointId,
    visitedIds,
    answeredQuizzes,
    open,
    onClose,
    onJumpToCheckpoint,
    onOpenManeuver,
  }: Props = $props()

  let tab: 'steps' | 'maneuvers' | 'traps' = $state('steps')

  const maneuverList: readonly ManeuverGuideId[] = [
    'uphill-park',
    'parallel-park',
    'three-point-turn',
    'reverse-park',
  ]
</script>

{#if open}
  <aside
    data-testid="route-drawer"
    class="fixed z-40 inset-x-2 bottom-24 max-h-[62dvh] sm:inset-x-auto sm:right-4 sm:top-36 sm:bottom-24 sm:w-88 sm:max-h-none rounded-2xl bg-white/96 backdrop-blur-md text-slate-900 border border-slate-200/90 shadow-2xl flex flex-col overflow-hidden"
  >
    <!-- Header -->
    <div class="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/90">
      <div class="min-w-0">
        <div class="text-xs font-extrabold text-slate-900 truncate">{route.name}</div>
        <div class="text-[11px] text-slate-500 truncate">
          {route.difficulty} · {route.durationLabel}
        </div>
      </div>
      <button
        type="button"
        onclick={onClose}
        aria-label="Close route drawer"
        class="p-1.5 rounded-lg hover:bg-slate-200/80 text-slate-500 cursor-pointer"
      >
        <X class="w-4 h-4" />
      </button>
    </div>

    <!-- Tabs -->
    <div class="grid grid-cols-3 gap-1 p-1.5 bg-slate-100 border-b border-slate-200 text-xs font-bold">
      <button
        type="button"
        onclick={() => (tab = 'steps')}
        class={`py-1.5 rounded-lg transition cursor-pointer ${
          tab === 'steps' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Steps ({route.checkpoints.length})
      </button>
      <button
        type="button"
        data-testid="drawer-tab-maneuvers"
        onclick={() => (tab = 'maneuvers')}
        class={`py-1.5 rounded-lg transition cursor-pointer ${
          tab === 'maneuvers'
            ? 'bg-white text-slate-950 shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Maneuvers
      </button>
      <button
        type="button"
        onclick={() => (tab = 'traps')}
        class={`py-1.5 rounded-lg transition cursor-pointer ${
          tab === 'traps' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Pass Traps
      </button>
    </div>

    <!-- Tab Body -->
    <div class="flex-1 overflow-y-auto custom-scroll p-2.5 space-y-2">
      {#if tab === 'steps'}
        {#each route.checkpoints as cp, idx}
          {@const isActive = cp.id === activeCheckpointId}
          {@const isVisited = visitedIds.has(cp.id)}
          {@const quizRec = answeredQuizzes[cp.id]}
          <button
            type="button"
            data-testid={`checkpoint-item-${cp.id}`}
            onclick={() => onJumpToCheckpoint(cp.id)}
            class={`w-full text-left rounded-xl p-2.5 border transition cursor-pointer ${
              isActive
                ? 'bg-blue-50 border-blue-500 shadow-sm'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class={`w-5 h-5 rounded-full text-[10px] font-mono-num font-bold flex items-center justify-center shrink-0 ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : isVisited
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {idx + 1}
                </span>
                <span class="text-xs font-bold text-slate-900 truncate">{cp.instruction}</span>
              </div>
              <span class="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                {cp.speedLimitKmh} km/h
              </span>
            </div>

            <div class="mt-1 pl-7 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span class="truncate">{cp.street}</span>
              <span class="font-mono-num shrink-0">{formatDistance(cp.distanceM)}</span>
            </div>

            {#if cp.trapWarning}
              <div class="mt-1.5 ml-7 text-[10.5px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-2 py-1 leading-snug">
                {cp.trapWarning}
              </div>
            {/if}

            {#if quizRec}
              <div class="mt-1.5 ml-7 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                <CheckCircle2 class="w-3 h-3" />
                {quizRec.correct ? 'Quiz Passed' : 'Quiz Reviewed'}
              </div>
            {/if}
          </button>
        {/each}
      {:else if tab === 'maneuvers'}
        {#each maneuverList as id}
          {@const m = MANEUVER_GUIDES[id]}
          <button
            type="button"
            data-testid={`open-maneuver-${id}`}
            onclick={() => onOpenManeuver(id)}
            class="w-full text-left rounded-xl p-3 bg-white border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/40 transition cursor-pointer flex items-center justify-between gap-2"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <ParkingSquare class="w-4 h-4 text-emerald-600 shrink-0" />
                <span class="text-xs font-extrabold text-slate-900 truncate">{m.title}</span>
              </div>
              <p class="text-[11px] text-slate-600 mt-0.5">{m.portUnionSpot}</p>
              <p class="text-[10.5px] text-red-700 mt-1 line-clamp-2">
                Trap: {m.autoFailRule}
              </p>
            </div>
            <ChevronRight class="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        {/each}
      {:else}
        <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-start gap-2">
          <ShieldCheck class="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <p class="text-[11.5px] text-emerald-950 leading-snug">
            <strong>Port Union DriveTest (91 Rylander Blvd):</strong> Keep head movements visible,
            respect the 40↔60 speed transitions, and master uphill parking on Durness Ave.
          </p>
        </div>

        {#each PORT_UNION_PASS_TIPS as tip}
          <div class="rounded-xl bg-white border border-slate-200 p-3">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-extrabold text-slate-900">{tip.title}</span>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 shrink-0">
                {tip.badge}
              </span>
            </div>
            <p class="text-[11.5px] text-slate-600 leading-relaxed mt-1">{tip.detail}</p>
          </div>
        {/each}

        <div class="rounded-xl bg-red-50 border border-red-200 p-3 flex items-start gap-2">
          <AlertTriangle class="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <p class="text-[11px] text-red-900 leading-snug">
            This simulator is an educational study tool based on common Port Union G2 patterns.
            Examiners may vary turns at any time—always follow posted signs and live instructions.
          </p>
        </div>
      {/if}
    </div>
  </aside>
{/if}
