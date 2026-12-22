import test from 'node:test'
import assert from 'node:assert/strict'
import { allPlayableMissionsComplete, playableMissionIds, resolveMissionScore, scoreForFailedAttempts } from '../src/missionRules.js'

test('scoring uses the server formula floor for failed attempts', () => {
  assert.equal(scoreForFailedAttempts(0), 100)
  assert.equal(scoreForFailedAttempts(1), 85)
  assert.equal(scoreForFailedAttempts(3), 55)
  assert.equal(scoreForFailedAttempts(9), 55)
})

test('final completion requires playable missions 1, 2, 3, and 5 only', () => {
  assert.deepEqual(playableMissionIds, [1, 2, 3, 5])
  assert.equal(allPlayableMissionsComplete([1, 2, 3]), false)
  assert.equal(allPlayableMissionsComplete([1, 2, 3, 5]), true)
  assert.equal(allPlayableMissionsComplete([1, 2, 3, 4]), false)
})

test('replaying a completed mission keeps its persisted score', () => {
  assert.equal(resolveMissionScore({ alreadyCompleted: true, storedScore: 175, earnedScore: 100 }), 175)
  assert.equal(resolveMissionScore({ alreadyCompleted: false, storedScore: 0, earnedScore: 85 }), 85)
})
