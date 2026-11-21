<script lang="ts">
  import { CheckCircle2, GraduationCap, XCircle } from 'lucide-svelte'
  import type { RouteCheckpoint } from '$lib/domain/schema'

  interface Props {
    checkpoint: RouteCheckpoint
    readinessPercent: number
    onSubmitAnswer: (selectedIndex: 0 | 1 | 2) => void
  }

  let { checkpoint, readinessPercent, onSubmitAnswer }: Props = $props()

  let chosen: 0 | 1 | 2 | null = $state(null)

  const quiz = $derived(checkpoint.quiz)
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

{#if quiz}
  <div
    data-testid="quiz-overlay"
    class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-4"
  >
    <div class="w-full max-w-lg rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 overflow-hidden">
      <div class="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <div class="w-8 h-8 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
            <GraduationCap class="w-4 h-4" />
          </div>
          <div class="min-w-0">
            <div class="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Examiner Decision Check · {checkpoint.street}
            </div>
            <div class="text-xs text-slate-300 truncate">{checkpoint.instruction}</div>
          </div>
        </div>
        <span class="shrink-0 text-xs font-mono-num font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
          {readinessPercent}% Ready
        </span>
      </div>

      <div class="p-4 space-y-3">
        <p class="text-sm sm:text-base font-bold text-slate-900 leading-snug">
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
              class={`w-full text-left px-3.5 py-2.5 rounded-xl border-2 text-xs sm:text-sm font-medium transition cursor-pointer flex items-start gap-2.5 ${
                chosen === null
                  ? 'border-slate-200 hover:border-blue-500 hover:bg-blue-50/50 text-slate-800'
                  : right
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                    : selected
                      ? 'border-red-500 bg-red-50 text-red-950'
                      : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
            >
              <span class="w-5 h-5 rounded-full border border-current flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5">
                {String.fromCharCode(65 + idx)}
              </span>
              <span class="flex-1 leading-snug">{option}</span>
              {#if chosen !== null && right}
                <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              {:else if chosen !== null && selected && !right}
                <XCircle class="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              {/if}
            </button>
          {/each}
        </div>

        {#if chosen !== null}
          <div
            data-testid="quiz-feedback"
            class={`rounded-xl p-3 text-xs sm:text-sm leading-relaxed border ${
              isCorrect
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div class="font-bold mb-0.5">
              {isCorrect ? 'Ideal Examiner Decision ✓' : 'Watch Out — Port Union Trap!'}
            </div>
            {quiz.examinerFeedback}
          </div>

          <button
            type="button"
            data-testid="quiz-continue-btn"
            onclick={handleContinue}
            class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-md cursor-pointer transition"
          >
            Continue Driving →
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}
