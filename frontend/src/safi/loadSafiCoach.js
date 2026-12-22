import { requestSafiCoach } from '../missionProgress.js'
import { buildCoachEvent, COACH_UNAVAILABLE } from './coachEvent.js'

const HINT_WAIT_MS = 18000

function unavailable() {
  return { available: false, result: null, caption: '', suggestedReply: '', message: COACH_UNAVAILABLE }
}

// The request carries mission, challenge, event IDs, and allowlisted signals only.
export async function loadSafiCoach({ playerId, sessionToken, missionId, challengeId, eventId, signals, signal }) {
  if (!playerId || !sessionToken) return unavailable()
  let body
  try {
    body = buildCoachEvent({ missionId, challengeId, eventId, signals })
  } catch {
    return unavailable()
  }

  try {
    const data = await requestSafiCoach(playerId, sessionToken, body, HINT_WAIT_MS, signal)
    if (!data?.available || data.result !== 'coach' || typeof data.caption !== 'string' || !data.caption.trim()) {
      return unavailable()
    }
    return {
      available: true,
      result: 'coach',
      caption: data.caption.trim(),
      suggestedReply: '',
      message: '',
    }
  } catch (error) {
    if (signal?.aborted) throw error
    return unavailable()
  }
}
