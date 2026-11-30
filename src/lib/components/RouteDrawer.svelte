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
  import type { G2Route, ManeuverGuideId, MapTheme, QuizAnswerRecord } from '$lib/domain/schema'
  import { formatDistance } from '$lib/engine/geo'

  interface Props {
    route: G2Route
    mapTheme: MapTheme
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
    mapTheme,
    activeCheckpointId,
    visitedIds,
    answeredQuizzes,
    open,
    onClose,
    onJumpToCheckpoint,
    onOpenManeuver,
  }: Props = $props()

  const isDark = $derived(mapTheme === 'night')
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
    class={`fixed z-40 inset-x-2 bottom-24 max-h-[62dvh] sm:inset-x-auto sm:right-4 sm:top-36 sm:bottom-24 sm:w-88 sm:max-h-none rounded-xl backdrop-blur-xl border shadow-2xl flex flex-col overflow-hidden transition-colors ${
      isDark
        ? 'bg-[#161b23]/96 text-slate-100 border-white/10'
        : 'bg-white/96 text-slate-900 border-slate-900/10'
    }`}
  >
    <!-- Header -->
    <div
      class={`flex items-center justify-between px-3.5 py-2.5 border-b ${
        isDark ? 'border-white/10 bg-white/[0.03]' : 'border-slate-900/8 bg-slate-50/90'
      }`}
    >
      <div class="min-w-0">
        <div class="text-xs font-bold tracking-tight truncate">{route.name}</div>
        <div class={`text-[10.5px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          {route.difficulty} · {route.durationLabel}
        </div>
      </div>
      <button
        type="button"
        onclick={onClose}
        aria-label="Close route drawer"
        class={`p-1.5 rounded-lg cursor-pointer transition ${
          isDark ? 'hover:bg-white/10 text-slate-400' : 'hover:bg-slate-200/80 text-slate-500'
        }`}
      >
        <X class="w-4 h-4" />
      </button>
    </div>

    <!-- Tabs -->
    <div
      class={`grid grid-cols-3 gap-1 p-1.5 border-b text-[11px] font-semibold ${
        isDark ? 'bg-white/[0.02] border-white/10' : 'bg-slate-100/90 border-slate-900/8'
      }`}
    >
      <button
        type="button"
        onclick={() => (tab = 'steps')}
        class={`py-1.5 rounded-lg transition cursor-pointer ${
          tab === 'steps'
            ? isDark
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-white text-slate-950 shadow-xs'
            : isDark
              ? 'text-slate-400 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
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
            ? isDark
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-white text-slate-950 shadow-xs'
            : isDark
              ? 'text-slate-400 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Maneuvers
      </button>
      <button
        type="button"
        onclick={() => (tab = 'traps')}
        class={`py-1.5 rounded-lg transition cursor-pointer ${
          tab === 'traps'
            ? isDark
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-white text-slate-950 shadow-xs'
            : isDark
              ? 'text-slate-400 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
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
                ? isDark
                  ? 'bg-blue-600/18 border-blue-500/60 shadow-xs'
                  : 'bg-blue-50/90 border-blue-500/70 shadow-xs'
                : isDark
                  ? 'bg-white/[0.03] border-white/8 hover:border-white/18 hover:bg-white/[0.06]'
                  : 'bg-white border-slate-900/10 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class={`w-5 h-5 rounded-md text-[10px] font-mono-num font-bold flex items-center justify-center shrink-0 ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : isVisited
                        ? isDark
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-100 text-emerald-800'
                        : isDark
                          ? 'bg-white/8 text-slate-400'
                          : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {idx + 1}
                </span>
                <span class="text-xs font-semibold truncate">{cp.instruction}</span>
              </div>
              <span
                class={`text-[10px] font-mono-num font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${
                  isDark ? 'bg-white/8 text-slate-300' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {cp.speedLimitKmh} km/h
              </span>
            </div>

            <div
              class={`mt-1 pl-7 flex items-center justify-between gap-2 text-[10.5px] ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              <span class="truncate">{cp.street}</span>
              <span class="font-mono-num shrink-0">{formatDistance(cp.distanceM)}</span>
            </div>

            {#if cp.trapWarning}
              <div
                class={`mt-1.5 ml-7 text-[10.5px] rounded-lg px-2 py-1 leading-snug border ${
                  isDark
                    ? 'text-amber-200 bg-amber-500/10 border-amber-400/25'
                    : 'text-amber-900 bg-amber-50 border-amber-200/80'
                }`}
              >
                {cp.trapWarning}
              </div>
            {/if}

            {#if quizRec}
              <div class="mt-1.5 ml-7 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-500">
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
            class={`w-full text-left rounded-xl p-3 border transition cursor-pointer flex items-center justify-between gap-2 ${
              isDark
                ? 'bg-white/[0.03] border-white/8 hover:border-blue-400/50 hover:bg-white/[0.06]'
                : 'bg-white border-slate-900/10 hover:border-blue-500/50 hover:bg-blue-50/40'
            }`}
          >
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <ParkingSquare class="w-4 h-4 text-blue-600 shrink-0" />
                <span class="text-xs font-bold truncate">{m.title}</span>
              </div>
              <p class={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {m.portUnionSpot}
              </p>
              <p class={`text-[10.5px] mt-1 line-clamp-2 ${isDark ? 'text-red-300' : 'text-red-700'}`}>
                Trap: {m.autoFailRule}
              </p>
            </div>
            <ChevronRight class="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        {/each}
      {:else}
        <div
          class={`rounded-xl border p-3 flex items-start gap-2 ${
            isDark
              ? 'bg-blue-500/10 border-blue-400/25 text-blue-100'
              : 'bg-blue-50 border-blue-200 text-slate-900'
          }`}
        >
          <ShieldCheck class="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <p class="text-[11.5px] leading-snug">
            <strong>Port Union DriveTest (91 Rylander Blvd):</strong> Keep head movements visible,
            respect the 40↔60 speed transitions, and master uphill parking on Durness Ave.
          </p>
        </div>

        {#each PORT_UNION_PASS_TIPS as tip}
          <div
            class={`rounded-xl border p-3 ${
              isDark ? 'bg-white/[0.03] border-white/8' : 'bg-white border-slate-900/10'
            }`}
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold">{tip.title}</span>
              <span
                class={`text-[9.5px] font-bold uppercase tracking-[0.04em] px-2 py-0.5 rounded-md shrink-0 ${
                  isDark ? 'bg-amber-400/20 text-amber-300' : 'bg-amber-100 text-amber-900'
                }`}
              >
                {tip.badge}
              </span>
            </div>
            <p class={`text-[11.5px] leading-relaxed mt-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {tip.detail}
            </p>
          </div>
        {/each}

        <div
          class={`rounded-xl border p-3 flex items-start gap-2 ${
            isDark
              ? 'bg-red-500/10 border-red-400/25 text-red-200'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <AlertTriangle class="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
          <p class="text-[11px] leading-snug">
            This simulator is an educational study tool based on common Port Union G2 patterns.
            Examiners may vary turns at any time—always follow posted signs and live instructions.
          </p>
        </div>
      {/if}
    </div>
  </aside>
{/if}
