import test from 'node:test'
import assert from 'node:assert/strict'
import { requireClassList, requireDashboard, requireLeaderboard } from '../src/savedRecords.js'

test('leaderboard rejects a missing or incomplete saved response', () => {
  assert.throws(() => requireLeaderboard(null), /saved leaderboard scores/)
  assert.throws(() => requireLeaderboard([{ rank: 1, nickname: 'Rio' }]), /incomplete leaderboard row/)
  assert.deepEqual(
    requireLeaderboard([{ rank: 1, nickname: 'Rio', total_score: 85, completed_mission_count: 1 }]),
    [{ rank: 1, nickname: 'Rio', total_score: 85, completed_mission_count: 1 }],
  )
})

test('class list and dashboard reject missing saved metrics', () => {
  assert.throws(() => requireClassList({}), /saved classes/)
  assert.throws(() => requireDashboard({ class: { id: 1, title: 'A', join_code: 'ABC123' } }), /saved class progress/)
  const dashboard = requireDashboard({
    class: { id: 1, title: 'Period A', join_code: 'ABC123', join_code_active: true },
    summary: {
      joined_students: 0,
      started_students: 0,
      finished_students: 0,
      explicit_hint_requests: 0,
    },
    status: { denominator: 0, not_started: 0, in_progress: 0, completed: 0 },
    missions: [],
    students: [],
    support: { message: 'No student has started a mission yet, so incomplete progress cannot be compared.' },
    hint_focus: { message: 'No explicit Safi hint requests yet.' },
  })
  assert.equal(dashboard.summary.joined_students, 0)
  assert.equal(dashboard.summary.explicit_hint_requests, 0)
})
