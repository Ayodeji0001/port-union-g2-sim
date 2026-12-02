<script lang="ts">
  import {
    Drawer,
    DrawerBackdrop,
    DrawerClose,
    DrawerContent,
    DrawerDescription,
    DrawerHandle,
    DrawerTitle,
  } from '@ui-sdk/svelte/drawer'
  import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/svelte/tabs'
  import {
    AlertTriangle,
    CheckCircle2,
    ChevronRight,
    ParkingSquare,
    ShieldCheck,
    X,
  } from 'lucide-svelte'
  import { onMount } from 'svelte'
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
  let tab = $state<'steps' | 'maneuvers' | 'traps'>('steps')
  let isDesktop = $state(true)

  onMount(() => {
    const mq = window.matchMedia('(min-width: 640px)')
    const sync = () => {
      isDesktop = mq.matches
    }
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  })

  const maneuverList: readonly ManeuverGuideId[] = [
    'uphill-park',
    'parallel-park',
    'three-point-turn',
    'reverse-park',
  ]
</script>

<Drawer
  {open}
  side={isDesktop ? 'right' : 'bottom'}
  driver="pointer"
  onOpenChange={(next) => {
    if (!next) onClose()
  }}
>
  <DrawerBackdrop class="bg-slate-950/35 backdrop-blur-[2px]" />
  <DrawerContent
    data-testid="route-drawer"
    class={`backdrop-blur-xl border shadow-2xl flex flex-col overflow-hidden outline-none transition-colors ${
      isDesktop
        ? 'w-96 max-w-[92vw] h-full rounded-l-2xl border-r-0'
        : 'w-full max-h-[76dvh] rounded-t-2xl border-b-0'
    } ${
      isDark
        ? 'bg-[#161b23]/98 text-slate-100 border-white/10'
        : 'bg-white/98 text-slate-900 border-slate-900/10'
    }`}
  >
    {#if !isDesktop}
      <div class="flex justify-center pt-2 pb-1 shrink-0">
        <DrawerHandle
          aria-label="Drag to dismiss drawer"
          class={`w-10 h-1 rounded-full cursor-grab active:cursor-grabbing ${
            isDark ? 'bg-white/20' : 'bg-slate-900/20'
          }`}
        />
      </div>
    {/if}

    <!-- Header -->
    <div
      class={`flex items-center justify-between px-3.5 py-2.5 border-b shrink-0 ${
        isDark ? 'border-white/10 bg-white/[0.03]' : 'border-slate-900/8 bg-slate-50/90'
      }`}
    >
      <div class="min-w-0">
        <DrawerTitle class="text-xs font-bold tracking-tight truncate">{route.name}</DrawerTitle>
        <DrawerDescription
          class={`text-[10.5px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}
        >
          {route.difficulty} · {route.durationLabel}
        </DrawerDescription>
      </div>
      <DrawerClose
        aria-label="Close route drawer"
        class={`p-1.5 rounded-lg cursor-pointer transition ${
          isDark ? 'hover:bg-white/10 text-slate-400' : 'hover:bg-slate-200/80 text-slate-500'
        }`}
      >
        <X class="w-4 h-4" />
      </DrawerClose>
    </div>

    <!-- Accessible Keyboard-Navigable Tabs -->
    <Tabs
      value={tab}
      onValueChange={(next) => {
        if (next === 'steps' || next === 'maneuvers' || next === 'traps') tab = next
      }}
      loop={true}
      class="flex-1 min-h-0 flex flex-col"
    >
      <TabsList
        aria-label="Route study sections"
        class={`grid grid-cols-3 gap-1 p-1.5 border-b text-[11px] font-semibold shrink-0 ${
          isDark ? 'bg-white/[0.02] border-white/10' : 'bg-slate-100/90 border-slate-900/8'
        }`}
      >
        <TabsTab
          value="steps"
          class={`py-1.5 rounded-lg transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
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
        </TabsTab>
        <TabsTab
          value="maneuvers"
          data-testid="drawer-tab-maneuvers"
          class={`py-1.5 rounded-lg transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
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
        </TabsTab>
        <TabsTab
          value="traps"
          class={`py-1.5 rounded-lg transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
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
        </TabsTab>
      </TabsList>

      <!-- Tab Body -->
      <TabsPanel value="steps" class="flex-1 overflow-y-auto custom-scroll p-2.5 space-y-2 outline-none">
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
      </TabsPanel>
      <TabsPanel value="maneuvers" class="flex-1 overflow-y-auto custom-scroll p-2.5 space-y-2 outline-none">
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
      </TabsPanel>
      <TabsPanel value="traps" class="flex-1 overflow-y-auto custom-scroll p-2.5 space-y-2 outline-none">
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
      </TabsPanel>
    </Tabs>
  </DrawerContent>
</Drawer>
