// Allowlisted Safi summaries. Do not add draft text or matched values to this object.

const ROUNDS = new Set(['phone', 'school'])
const CONTEXTS = { phone: 'riley_asked_phone', school: 'riley_asked_school' }
const TOKEN = /^(?:AGREE|DECLINE|GREETING|INTENT_TO_SHARE|NEGATION|OFFER|REFUSAL|SAFE_CHAT|TOPIC_\[PHONE\]|TOPIC_\[PLACE\]|TOPIC_\[SCHOOL\]|UNCLEAR)$/

export function buildHintEvent({ sessionId, roundId, summary }) {
  const tokens = typeof summary === 'string' ? summary.split(' ') : []
  if (!ROUNDS.has(roundId) || tokens.length === 0 || tokens.some((token) => !TOKEN.test(token))) {
    throw new Error('Mission 4 hints need a known round and an allowlisted summary.')
  }
  return {
    session_id: sessionId,
    round_id: roundId,
    context_id: CONTEXTS[roundId],
    summary,
  }
}
