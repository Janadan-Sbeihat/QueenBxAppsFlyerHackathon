import { inspectDraft, signalKey } from '../socialHubRules.js'

// Reviews a draft as soon as its allowlisted signal changes.
// Equivalent signals share one in-flight request. Raw drafts stay local.
export function createLiveReview({ inspect = inspectDraft, requestHint }) {
  let generation = 0
  let activeSignal = ''
  let abort = null
  let inFlight = false
  let completed = new Map()

  function cancel() {
    generation += 1
    abort?.abort()
    abort = null
    inFlight = false
  }

  function reset() {
    cancel()
    activeSignal = ''
    completed = new Map()
  }

  async function review(draft, roundId) {
    const verdict = inspect(draft, roundId)
    const signal = signalKey(roundId, verdict)
    if (signal === activeSignal && (inFlight || completed.has(signal) || verdict.hint === 'none')) {
      return {
        started: false,
        signal,
        verdict,
        cached: completed.get(signal) || null,
      }
    }

    cancel()
    activeSignal = signal
    if (verdict.hint === 'none' || !verdict.summary) {
      return { started: false, signal, verdict, cached: null, cleared: true }
    }

    const cached = completed.get(signal)
    if (cached) {
      return { started: false, signal, verdict, cached, speak: false }
    }

    const myGeneration = generation
    const controller = new AbortController()
    abort = controller
    inFlight = true
    try {
      const result = await requestHint({
        roundId,
        summary: verdict.summary,
        signal: controller.signal,
      })
      if (myGeneration !== generation || activeSignal !== signal) {
        return { started: true, stale: true, signal, verdict }
      }
      inFlight = false
      abort = null
      if (!result?.available) {
        return { started: true, signal, verdict, unavailable: result?.message || '' }
      }
      if (result.result !== 'risky' && result.result !== 'uncertain') {
        return { started: true, signal, verdict, safe: true }
      }
      const hint = { caption: result.caption, suggestedReply: result.suggestedReply || '' }
      completed.set(signal, hint)
      return { started: true, signal, verdict, hint, speak: true }
    } catch (error) {
      if (myGeneration === generation) {
        inFlight = false
        abort = null
      }
      if (controller.signal.aborted) return { started: true, aborted: true, signal, verdict }
      throw error
    }
  }

  return {
    review,
    cancel,
    reset,
    getActiveSignal: () => activeSignal,
  }
}
