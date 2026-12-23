import assert from 'node:assert/strict'
import test from 'node:test'

import { applyFailure, applyReply, buildHistory, HISTORY_TURNS } from './chatHistory.js'

const user = (id, content) => ({ id, role: 'user', content, inHistory: false })
const ok = (reply, notice = null) => ({ available: true, reply, notice, sent_to_ai: true })

test('a normal exchange is kept for the next message', () => {
  const messages = applyReply([user('1', 'What is phishing?')], '1', ok('A trick to steal info.'))

  assert.deepEqual(buildHistory(messages), [
    { role: 'user', content: 'What is phishing?' },
    { role: 'assistant', content: 'A trick to steal info.' },
  ])
})

test('a blocked message is never sent again', () => {
  const messages = applyReply(
    [user('1', 'my phone is 0521234567')],
    '1',
    { available: true, reply: 'Whoa, stop!', notice: 'personal_info', sent_to_ai: false },
  )

  assert.equal(messages[0].blocked, true)
  assert.deepEqual(buildHistory(messages), [])
})

test('unsafe and trusted-adult exchanges stay out of the history', () => {
  for (const notice of ['unsafe', 'trusted_adult']) {
    const messages = applyReply([user('1', 'something')], '1', ok('Let us keep it kind.', notice))
    assert.deepEqual(buildHistory(messages), [])
  }
})

test('a hidden-password exchange is kept, the server hides it again', () => {
  const messages = applyReply([user('1', 'is Luna2015 good?')], '1', ok('Never share passwords!', 'password_hidden'))

  assert.equal(buildHistory(messages).length, 2)
})

test('unavailable replies and failed requests are not kept', () => {
  const unavailable = applyReply([user('1', 'hi')], '1', { available: false, reply: "Safi can't chat", notice: null })
  const failed = applyFailure([user('2', 'hi')], '2', 'Try again soon')

  assert.deepEqual(buildHistory(unavailable), [])
  assert.deepEqual(buildHistory(failed), [])
  assert.equal(failed.at(-1).role, 'assistant')
})

test('only the last turns are sent', () => {
  let messages = []
  for (let i = 0; i < 6; i += 1) {
    messages = applyReply([...messages, user(String(i), `question ${i}`)], String(i), ok(`answer ${i}`))
  }

  const history = buildHistory(messages)
  assert.equal(history.length, HISTORY_TURNS)
  assert.equal(history.at(-1).content, 'answer 5')
  assert.ok(!history.some((turn) => turn.content === 'question 0'))
})
