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
    <AlertDialogBackdrop class="bg-slate-950/60 backdrop-blur-sm" />
    <AlertDialogContent
      data-testid="quiz-overlay"
      class={`fixed inset-0 m-auto z-50 h-fit max-h-[90dvh] w-[min(32rem,calc(100%-1.5rem))] rounded-xl shadow-2xl border overflow-y-auto outline-none ${
        isDark
          ? 'bg-[#161b23]/98 text-slate-100 border-white/12'
          : 'bg-white/98 text-slate-900 border-slate-900/10'
      }`}
    >
      <div
        class={`px-4 py-3 flex items-center justify-between gap-2 border-b ${
          isDark
            ? 'bg-white/[0.04] text-white border-white/10'
            : 'bg-slate-50 text-slate-900 border-slate-900/8'
        }`}
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <GraduationCap class="w-4 h-4" />
          </div>
          <div class="min-w-0">
            <AlertDialogTitle
              class="text-[10px] font-bold uppercase tracking-[0.06em] text-blue-600 dark:text-blue-400"
            >
              Examiner Check · {checkpoint.street}
            </AlertDialogTitle>
            <AlertDialogDescription
              class={`text-xs truncate ${isDark ? 'text-slate-300' : 'text-slate-600'}`}
            >
              {checkpoint.instruction}
            </AlertDialogDescription>
          </div>
        </div>
        <span
          class={`shrink-0 text-[11px] font-mono-num font-bold px-2 py-0.5 rounded-lg ${
            isDark ? 'bg-emerald-500/18 text-emerald-300' : 'bg-emerald-100 text-emerald-800'
          }`}
        >
          {readinessPercent}% Ready
        </span>
      </div>

      <div class="p-4 space-y-3">
        <p class="text-sm sm:text-[15px] font-bold leading-snug">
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
              class={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition cursor-pointer flex items-start gap-2.5 ${
                chosen === null
                  ? isDark
                    ? 'border-white/10 hover:border-blue-400 hover:bg-blue-500/10 text-slate-200'
                    : 'border-slate-900/10 hover:border-blue-500 hover:bg-blue-50/50 text-slate-800'
                  : right
                    ? isDark
                      ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                      : 'border-emerald-500 bg-emerald-50 text-emerald-950'
                    : selected
                      ? isDark
                        ? 'border-red-400 bg-red-500/15 text-red-100'
                        : 'border-red-500 bg-red-50 text-red-950'
                      : isDark
                        ? 'border-white/8 bg-white/[0.02] text-slate-500'
                        : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
            >
              <span class="w-5 h-5 rounded-md border border-current flex items-center justify-center text-[10.5px] font-mono-num font-bold shrink-0 mt-0.5">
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
            class={`rounded-xl p-3 text-xs sm:text-sm leading-relaxed border ${
              isCorrect
                ? isDark
                  ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-100'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : isDark
                  ? 'bg-amber-500/12 border-amber-400/30 text-amber-100'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div class="font-bold mb-0.5">
              {isCorrect ? 'Ideal Examiner Decision' : 'Watch Out — Port Union Trap'}
            </div>
            {quiz.examinerFeedback}
          </div>

          <button
            type="button"
            data-testid="quiz-continue-btn"
            onclick={handleContinue}
            class="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm shadow-xs cursor-pointer transition"
          >
            Continue Driving
          </button>
        {/if}
      </div>
    </AlertDialogContent>
  {/if}
</AlertDialog>
