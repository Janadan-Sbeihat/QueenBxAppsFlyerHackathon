import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCoachEvent, buildPasswordSignals } from './coachEvent.js'

test('coach events stay limited to known ids', () => {
  const event = buildCoachEvent({
    missionId: 3,
    challengeId: 'inspect',
    eventId: 'hint_requested',
  })
  assert.deepEqual(event, {
    mission_id: 3,
    challenge_id: 'inspect',
    event_id: 'hint_requested',
    signals: [],
  })
  assert.throws(() => buildCoachEvent({ missionId: 5, challengeId: 'reward', eventId: 'card_number' }))
})

test('password coaching sends signals and never the password', () => {
  const signals = buildPasswordSignals({
    value: 'RiverPlanetTigerPurple47!',
    long: true,
    repeated: false,
    personal: false,
    common: false,
    unpredictable: true,
    varied: true,
  })
  const event = buildCoachEvent({
    missionId: 2,
    challengeId: 'build',
    eventId: 'hint_requested',
    signals,
  })
  const encoded = JSON.stringify(event)
  assert.deepEqual(signals, ['LENGTH_OK', 'UNIQUE', 'NO_PERSONAL', 'UNCOMMON', 'VARIED'])
  assert.equal(encoded.includes('River'), false)
  assert.equal(encoded.includes('47'), false)
  assert.throws(() => buildCoachEvent({
    missionId: 1,
    challengeId: 'identity',
    eventId: 'hint_requested',
    signals: ['LENGTH_SHORT'],
  }))
})
