<script lang="ts">
  import {
    AlertDialog,
    AlertDialogBackdrop,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogTitle,
  } from '@ui-sdk/svelte/alert-dialog'
  import { CheckCircle2, GraduationCap, XCircle } from 'lucide-svelte'
  import type { MapTheme, RouteCheckpoint } from '$lib/domain/schema'

  interface Props {
    checkpoint: RouteCheckpoint | null
    mapTheme: MapTheme
    readinessPercent: number
    onSubmitAnswer: (selectedIndex: 0 | 1 | 2) => void
  }

  let { checkpoint, mapTheme, readinessPercent, onSubmitAnswer }: Props = $props()

  const isDark = $derived(mapTheme === 'night')
  let chosen: 0 | 1 | 2 | null = $state(null)

  const quiz = $derived(checkpoint?.quiz)
  const isCorrect = $derived(chosen !== null && quiz !== undefined && chosen === quiz.correctIndex)

  function pick(idx: 0 | 1 | 2) {
    if (chosen !== null) return
    chosen = idx
  }

  function handleContinue() {
    if (chosen === null) return
    const selected = chosen
    chosen = null
    onSubmitAnswer(selected)
  }
</script>

<AlertDialog open={Boolean(checkpoint && quiz)} dismissible={false}>
  {#if checkpoint && quiz}
    <AlertDialogBackdrop class="bg-black/50 backdrop-blur-md" />
    <AlertDialogContent
      data-testid="quiz-overlay"
      class={`fixed inset-0 m-auto z-50 h-fit max-h-[90dvh] w-[min(32rem,calc(100%-1.5rem))] rounded-2xl shadow-2xl border overflow-y-auto outline-none backdrop-blur-2xl ${
        isDark
          ? 'bg-[#111113]/96 text-white border-white/[0.09]'
          : 'bg-white/96 text-neutral-950 border-black/[0.08]'
      }`}
    >
      <div
        class={`px-5 py-4 flex items-center justify-between gap-3 border-b ${
          isDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
        }`}
      >
        <div class="flex items-center gap-3 min-w-0">
          <div
            class={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              isDark ? 'bg-white/[0.08] text-white' : 'bg-black/[0.05] text-neutral-900'
            }`}
          >
            <GraduationCap class="w-4 h-4 stroke-[1.75]" />
          </div>
          <div class="min-w-0">
            <AlertDialogTitle
              class={`text-[11.5px] font-medium tracking-tight ${
                isDark ? 'text-white/50' : 'text-neutral-500'
              }`}
            >
              Examiner Check · {checkpoint.street}
            </AlertDialogTitle>
            <AlertDialogDescription class="text-[13px] font-medium truncate">
              {checkpoint.instruction}
            </AlertDialogDescription>
          </div>
        </div>
        <span
          class={`shrink-0 text-[11.5px] font-mono-num font-medium px-2.5 py-1 rounded-full ${
            isDark ? 'bg-white/[0.07] text-white/75' : 'bg-black/[0.05] text-neutral-700'
          }`}
        >
          {readinessPercent}% Ready
        </span>
      </div>

      <div class="p-5 space-y-4">
        <p class="text-[15px] font-medium tracking-[-0.015em] leading-snug">
          {quiz.question}
        </p>

        <div class="space-y-2">
          {#each quiz.options as option, idx}
            {@const optionIdx = idx as 0 | 1 | 2}
            {@const selected = chosen === optionIdx}
            {@const right = quiz.correctIndex === optionIdx}
            <button
              type="button"
              data-testid={`quiz-option-${idx}`}
              disabled={chosen !== null}
              onclick={() => pick(optionIdx)}
              class={`w-full text-left px-3.5 py-3 rounded-xl border text-[13px] font-normal transition cursor-pointer flex items-start gap-3 ${
                chosen === null
                  ? isDark
                    ? 'border-white/[0.08] hover:border-white/25 hover:bg-white/[0.05] text-white/85'
                    : 'border-black/[0.08] hover:border-black/25 hover:bg-black/[0.03] text-neutral-800'
                  : right
                    ? isDark
                      ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-100'
                      : 'border-emerald-600/40 bg-emerald-50 text-emerald-950'
                    : selected
                      ? isDark
                        ? 'border-red-500/50 bg-red-500/12 text-red-100'
                        : 'border-red-500/40 bg-red-50 text-red-950'
                      : isDark
                        ? 'border-white/[0.05] text-white/30'
                        : 'border-black/[0.05] text-neutral-400'
              }`}
            >
              <span class="w-5 h-5 rounded-md border border-current/30 flex items-center justify-center text-[11px] font-mono-num font-medium shrink-0 mt-0.5 opacity-75">
                {String.fromCharCode(65 + idx)}
              </span>
              <span class="flex-1 leading-snug">{option}</span>
              {#if chosen !== null && right}
                <CheckCircle2 class="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              {:else if chosen !== null && selected && !right}
                <XCircle class="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              {/if}
            </button>
          {/each}
        </div>

        {#if chosen !== null}
          <div
            data-testid="quiz-feedback"
            class={`rounded-xl p-3.5 text-[13px] leading-relaxed border ${
              isCorrect
                ? isDark
                  ? 'bg-emerald-500/[0.09] border-emerald-500/25 text-emerald-100'
                  : 'bg-emerald-50/90 border-emerald-600/20 text-emerald-950'
                : isDark
                  ? 'bg-amber-500/[0.09] border-amber-500/25 text-amber-100'
                  : 'bg-amber-50/90 border-amber-600/20 text-amber-950'
            }`}
          >
            <div class="font-medium mb-1">
              {isCorrect ? 'Ideal Examiner Decision' : 'Watch Out — Port Union Trap'}
            </div>
            <p class="opacity-85">{quiz.examinerFeedback}</p>
          </div>

          <button
            type="button"
            data-testid="quiz-continue-btn"
            onclick={handleContinue}
            class={`w-full py-2.5 rounded-xl font-medium text-[13px] cursor-pointer transition ${
              isDark
                ? 'bg-white hover:bg-neutral-200 text-neutral-950'
                : 'bg-neutral-950 hover:bg-neutral-800 text-white'
            }`}
          >
            Continue Driving
          </button>
        {/if}
      </div>
    </AlertDialogContent>
  {/if}
</AlertDialog>
