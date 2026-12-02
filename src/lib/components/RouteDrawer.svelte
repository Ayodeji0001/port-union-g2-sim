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
  <DrawerBackdrop class="bg-black/35 backdrop-blur-[2px]" />
  <DrawerContent
    data-testid="route-drawer"
    class={`backdrop-blur-2xl border shadow-2xl flex flex-col overflow-hidden outline-none transition-colors ${
      isDesktop
        ? 'w-96 max-w-[92vw] h-full rounded-l-2xl border-r-0'
        : 'w-full max-h-[78dvh] rounded-t-2xl border-b-0'
    } ${
      isDark
        ? 'bg-[#111113]/96 text-white border-white/[0.08]'
        : 'bg-white/96 text-neutral-950 border-black/[0.08]'
    }`}
  >
    {#if !isDesktop}
      <div class="flex justify-center pt-2.5 pb-1 shrink-0">
        <DrawerHandle
          aria-label="Drag to dismiss drawer"
          class={`w-9 h-1 rounded-full cursor-grab active:cursor-grabbing ${
            isDark ? 'bg-white/20' : 'bg-black/15'
          }`}
        />
      </div>
    {/if}

    <!-- Quiet Header -->
    <div
      class={`flex items-center justify-between px-4 py-3.5 border-b shrink-0 ${
        isDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
      }`}
    >
      <div class="min-w-0">
        <DrawerTitle class="text-[14px] font-medium tracking-[-0.015em] truncate">
          {route.name}
        </DrawerTitle>
        <DrawerDescription
          class={`text-[12px] font-normal truncate mt-0.5 ${
            isDark ? 'text-white/45' : 'text-neutral-500'
          }`}
        >
          {route.difficulty} · {route.durationLabel}
        </DrawerDescription>
      </div>
      <DrawerClose
        aria-label="Close route drawer"
        class={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer transition ${
          isDark
            ? 'hover:bg-white/[0.08] text-white/50 hover:text-white'
            : 'hover:bg-black/[0.05] text-neutral-400 hover:text-neutral-950'
        }`}
      >
        <X class="w-4 h-4 stroke-[1.75]" />
      </DrawerClose>
    </div>

    <!-- Minimalist Monochrome Tabs -->
    <Tabs
      value={tab}
      onValueChange={(next) => {
        if (next === 'steps' || next === 'maneuvers' || next === 'traps') tab = next
      }}
      loop={true}
      class="flex-1 min-h-0 flex flex-col"
    >
      <div class={`px-3 py-2 border-b shrink-0 ${isDark ? 'border-white/[0.07]' : 'border-black/[0.06]'}`}>
        <TabsList
          aria-label="Route study sections"
          class={`grid grid-cols-3 gap-0.5 p-0.5 rounded-xl text-[12px] ${
            isDark ? 'bg-white/[0.06]' : 'bg-black/[0.045]'
          }`}
        >
          <TabsTab
            value="steps"
            class={`py-1.5 rounded-[10px] transition cursor-pointer outline-none ${
              tab === 'steps'
                ? isDark
                  ? 'bg-white/[0.14] text-white font-medium'
                  : 'bg-white text-neutral-950 font-medium shadow-2xs'
                : isDark
                  ? 'text-white/45 hover:text-white/80'
                  : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Steps ({route.checkpoints.length})
          </TabsTab>
          <TabsTab
            value="maneuvers"
            data-testid="drawer-tab-maneuvers"
            class={`py-1.5 rounded-[10px] transition cursor-pointer outline-none ${
              tab === 'maneuvers'
                ? isDark
                  ? 'bg-white/[0.14] text-white font-medium'
                  : 'bg-white text-neutral-950 font-medium shadow-2xs'
                : isDark
                  ? 'text-white/45 hover:text-white/80'
                  : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Maneuvers
          </TabsTab>
          <TabsTab
            value="traps"
            class={`py-1.5 rounded-[10px] transition cursor-pointer outline-none ${
              tab === 'traps'
                ? isDark
                  ? 'bg-white/[0.14] text-white font-medium'
                  : 'bg-white text-neutral-950 font-medium shadow-2xs'
                : isDark
                  ? 'text-white/45 hover:text-white/80'
                  : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Pass Traps
          </TabsTab>
        </TabsList>
      </div>

      <!-- Steps Tab -->
      <TabsPanel value="steps" class="flex-1 overflow-y-auto custom-scroll p-3 space-y-1.5 outline-none">
        {#each route.checkpoints as cp, idx}
          {@const isActive = cp.id === activeCheckpointId}
          {@const isVisited = visitedIds.has(cp.id)}
          {@const quizRec = answeredQuizzes[cp.id]}
          <button
            type="button"
            data-testid={`checkpoint-item-${cp.id}`}
            onclick={() => onJumpToCheckpoint(cp.id)}
            class={`w-full text-left rounded-xl px-3 py-2.5 border transition cursor-pointer ${
              isActive
                ? isDark
                  ? 'bg-white/[0.08] border-white/[0.18]'
                  : 'bg-black/[0.045] border-black/[0.14]'
                : isDark
                  ? 'bg-transparent border-transparent hover:bg-white/[0.04]'
                  : 'bg-transparent border-transparent hover:bg-black/[0.03]'
            }`}
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <span
                  class={`w-5 h-5 rounded-md text-[11px] font-mono-num font-medium flex items-center justify-center shrink-0 ${
                    isActive
                      ? isDark
                        ? 'bg-white text-neutral-950'
                        : 'bg-neutral-950 text-white'
                      : isVisited
                        ? isDark
                          ? 'bg-emerald-500/18 text-emerald-400'
                          : 'bg-emerald-500/12 text-emerald-700'
                        : isDark
                          ? 'bg-white/[0.06] text-white/45'
                          : 'bg-black/[0.05] text-neutral-500'
                  }`}
                >
                  {idx + 1}
                </span>
                <span class="text-[13px] font-medium tracking-[-0.01em] truncate">
                  {cp.instruction}
                </span>
              </div>
              <span
                class={`text-[11px] font-mono-num shrink-0 ${
                  isDark ? 'text-white/45' : 'text-neutral-500'
                }`}
              >
                {cp.speedLimitKmh} km/h
              </span>
            </div>

            <div
              class={`mt-1 pl-[30px] flex items-center justify-between gap-2 text-[11.5px] ${
                isDark ? 'text-white/45' : 'text-neutral-500'
              }`}
            >
              <span class="truncate">{cp.street}</span>
              <span class="font-mono-num shrink-0">{formatDistance(cp.distanceM)}</span>
            </div>

            {#if cp.trapWarning}
              <div
                class={`mt-1.5 ml-[30px] text-[11.5px] leading-relaxed ${
                  isDark ? 'text-amber-400/85' : 'text-amber-700'
                }`}
              >
                {cp.trapWarning}
              </div>
            {/if}

            {#if quizRec}
              <div class="mt-1.5 ml-[30px] inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500">
                <CheckCircle2 class="w-3 h-3" />
                <span>{quizRec.correct ? 'Quiz Passed' : 'Quiz Reviewed'}</span>
              </div>
            {/if}
          </button>
        {/each}
      </TabsPanel>

      <!-- Maneuvers Tab -->
      <TabsPanel value="maneuvers" class="flex-1 overflow-y-auto custom-scroll p-3 space-y-2 outline-none">
        {#each maneuverList as id}
          {@const m = MANEUVER_GUIDES[id]}
          <button
            type="button"
            data-testid={`open-maneuver-${id}`}
            onclick={() => onOpenManeuver(id)}
            class={`w-full text-left rounded-xl p-3.5 border transition cursor-pointer flex items-center justify-between gap-3 ${
              isDark
                ? 'bg-white/[0.03] border-white/[0.07] hover:bg-white/[0.06]'
                : 'bg-black/[0.02] border-black/[0.06] hover:bg-black/[0.045]'
            }`}
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <ParkingSquare class={`w-4 h-4 stroke-[1.75] shrink-0 ${isDark ? 'text-white/70' : 'text-neutral-700'}`} />
                <span class="text-[13.5px] font-medium tracking-[-0.01em] truncate">{m.title}</span>
              </div>
              <p class={`text-[12px] mt-1 ${isDark ? 'text-white/50' : 'text-neutral-500'}`}>
                {m.portUnionSpot}
              </p>
              <p class={`text-[11.5px] mt-1.5 line-clamp-2 ${isDark ? 'text-red-400/85' : 'text-red-600'}`}>
                {m.autoFailRule}
              </p>
            </div>
            <ChevronRight class="w-4 h-4 opacity-40 shrink-0" />
          </button>
        {/each}
      </TabsPanel>

      <!-- Pass Traps Tab -->
      <TabsPanel value="traps" class="flex-1 overflow-y-auto custom-scroll p-3 space-y-2.5 outline-none">
        <div
          class={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
            isDark
              ? 'bg-white/[0.03] border-white/[0.08] text-white/85'
              : 'bg-black/[0.025] border-black/[0.07] text-neutral-800'
          }`}
        >
          <ShieldCheck class="w-4 h-4 stroke-[1.75] opacity-70 shrink-0 mt-0.5" />
          <p class="text-[12px] leading-relaxed">
            <span class="font-medium">Port Union DriveTest (91 Rylander Blvd):</span> Keep head movements
            visible, respect 40↔60 speed drops, and master uphill parking on Durness Ave.
          </p>
        </div>

        {#each PORT_UNION_PASS_TIPS as tip}
          <div
            class={`rounded-xl border p-3.5 ${
              isDark ? 'bg-white/[0.02] border-white/[0.07]' : 'bg-white border-black/[0.07]'
            }`}
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-[13px] font-medium tracking-[-0.01em]">{tip.title}</span>
              <span
                class={`text-[11px] font-medium shrink-0 ${
                  isDark ? 'text-amber-400/90' : 'text-amber-700'
                }`}
              >
                {tip.badge}
              </span>
            </div>
            <p class={`text-[12px] leading-relaxed mt-1 ${isDark ? 'text-white/55' : 'text-neutral-600'}`}>
              {tip.detail}
            </p>
          </div>
        {/each}

        <div
          class={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
            isDark
              ? 'bg-red-500/[0.08] border-red-500/20 text-red-200/90'
              : 'bg-red-50/80 border-red-500/20 text-red-900'
          }`}
        >
          <AlertTriangle class="w-4 h-4 text-red-500 stroke-[1.75] shrink-0 mt-0.5" />
          <p class="text-[11.5px] leading-relaxed">
            Educational study simulator based on common Port Union G2 patterns. Examiners may vary
            turns at any time—always follow posted signs and live instructions.
          </p>
        </div>
      </TabsPanel>
    </Tabs>
  </DrawerContent>
</Drawer>
