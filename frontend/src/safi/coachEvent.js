const SCENARIOS = {
  1: { identity: new Set(['hint_requested', 'incorrect_choice']) },
  2: {
    detective: new Set(['hint_requested', 'incorrect_submit']),
    build: new Set(['hint_requested', 'incorrect_submit']),
    secure: new Set(['hint_requested', 'incorrect_submit']),
  },
  3: {
    inspect: new Set(['hint_requested', 'preview_needed', 'incorrect_inspect']),
    decision: new Set(['hint_requested', 'incorrect_decision']),
  },
  5: {
    reward: new Set(['hint_requested', 'form_focused']),
    decision: new Set(['hint_requested', 'unsafe_choice']),
  },
}

const BUILD_SIGNALS = new Set([
  'EMPTY',
  'LENGTH_SHORT',
  'LENGTH_OK',
  'REPEATED',
  'UNIQUE',
  'PERSONAL',
  'NO_PERSONAL',
  'COMMON',
  'UNCOMMON',
  'VARIED',
  'NOT_VARIED',
])

export const COACH_UNAVAILABLE = "Safi's hint isn't available right now. You can keep playing."

export function buildCoachEvent({ missionId, challengeId, eventId, signals = [] }) {
  const events = SCENARIOS[missionId]?.[challengeId]
  const nextSignals = Array.isArray(signals) ? signals : []
  if (!events?.has(eventId)) {
    throw new Error('Safi only accepts a known mission, challenge, and event.')
  }
  if (nextSignals.length !== new Set(nextSignals).size || nextSignals.some((signal) => !BUILD_SIGNALS.has(signal))) {
    throw new Error('Safi only accepts allowlisted game signals.')
  }
  if (nextSignals.length && (missionId !== 2 || challengeId !== 'build')) {
    throw new Error('Safi only accepts allowlisted game signals.')
  }
  return {
    mission_id: missionId,
    challenge_id: challengeId,
    event_id: eventId,
    signals: nextSignals,
  }
}

export function buildPasswordSignals(evaluation) {
  if (!evaluation?.value) return ['EMPTY']
  return [
    evaluation.long ? 'LENGTH_OK' : 'LENGTH_SHORT',
    evaluation.repeated ? 'REPEATED' : 'UNIQUE',
    evaluation.personal ? 'PERSONAL' : 'NO_PERSONAL',
    evaluation.common || !evaluation.unpredictable ? 'COMMON' : 'UNCOMMON',
    evaluation.varied ? 'VARIED' : 'NOT_VARIED',
  ]
}
