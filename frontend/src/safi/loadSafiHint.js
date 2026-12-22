import { requestSocialHubHint } from '../missionProgress.js'
import { buildHintEvent } from './hintEvent.js'

const HINT_WAIT_MS = 18000

export const UNAVAILABLE_MESSAGE = "Safi's hint isn't available right now. You can still send a safe reply."

function unavailable() {
  return { available: false, result: null, caption: '', suggestedReply: '', message: UNAVAILABLE_MESSAGE }
}

// The request carries the allowlisted summary and fictional context only.
// A failed request never substitutes a prerecorded coaching line.
export async function loadSafiHint({ playerId, sessionToken, sessionId, roundId, summary, signal }) {
  if (!playerId || !sessionToken || !sessionId) return unavailable()
  let body
  try {
    body = buildHintEvent({ sessionId, roundId, summary })
  } catch {
    return unavailable()
  }

  try {
    const data = await requestSocialHubHint(playerId, sessionToken, body, HINT_WAIT_MS, signal)
    if (!data?.available) return unavailable()
    if (data.result === 'safe') {
      return { available: true, result: 'safe', caption: '', suggestedReply: '', message: '' }
    }
    if ((data.result !== 'risky' && data.result !== 'uncertain') || typeof data.caption !== 'string' || !data.caption.trim()) {
      return unavailable()
    }
    return {
      available: true,
      result: data.result,
      caption: data.caption.trim(),
      suggestedReply: typeof data.suggested_reply === 'string' ? data.suggested_reply.trim() : '',
      message: '',
    }
  } catch (error) {
    if (signal?.aborted) throw error
    return unavailable()
  }
}
