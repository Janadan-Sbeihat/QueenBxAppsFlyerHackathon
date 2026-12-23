import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeClassCode } from '../src/class/classSession.js'

test('class codes ignore spaces and casing', () => {
  assert.equal(normalizeClassCode('  k7m2qp '), 'K7M2QP')
  assert.equal(normalizeClassCode('ab c234'), 'ABC234')
})
