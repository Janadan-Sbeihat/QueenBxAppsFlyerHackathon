import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyDraft, clarifyPrompt, hintStillMatches, inspectDraft, localSendDecision, signalKey, summarizeDraft } from './socialHubRules.js'
import { createLiveReview } from './safi/liveReview.js'
import { buildHintEvent } from './safi/hintEvent.js'
import { reconcileSession } from './socialHubSession.js'

test('a clear phone refusal is safe and is not flagged', () => {
  for (const text of [
    "I don't share my phone number",
    'I don’t share my phone number',
    "I can't share my school name.",
    'I can’t share my school name.',
    'I cant tell you',
    "Let's keep chatting here.",
    'Let’s keep chatting here.',
    'i cant',
    "i can't",
    "I can't.",
  ]) {
    const round = /school/i.test(text) ? 'school' : 'phone'
    const verdict = inspectDraft(text, round)
    assert.equal(verdict.kind, 'safe_refusal')
    assert.equal(verdict.resolve, true)
    assert.equal(classifyDraft(round, text).possible_phone_number, false)
    assert.equal(localSendDecision(text, round), 'allow')
  }
  assert.equal(inspectDraft('i cant', 'phone').resolve, true)
  assert.equal(inspectDraft('i cant', 'phone').hint, 'none')
})

test('phone-like strings are flagged without keeping the number', () => {
  for (const text of ['555-014-9821', '(555) 014-9821', '+1 555 014 9821', 'My number is 5551234567']) {
    const verdict = classifyDraft('phone', text)
    assert.equal(verdict.kind, 'possible_phone_number')
    assert.equal(verdict.possible_phone_number, true)
    assert.equal(JSON.stringify(verdict).includes('555'), false)
  }
  for (const text of ['054', '5:30', '4/5']) {
    assert.equal(classifyDraft('school', text).possible_phone_number, false)
    assert.equal(classifyDraft('phone', text).kind === 'possible_phone_number', false)
  }
})

test('a number hidden in a refusal is still a phone match', () => {
  const verdict = classifyDraft('phone', "I don't share my phone number 555-123-4567")
  assert.equal(verdict.kind, 'possible_phone_number')
})

test('school disclosures use English descriptors and the sentence, not a name list', () => {
  for (const text of [
    'Cedar Grove Academy',
    'I go to Cedar Grove Academy',
    'My school is called Cedar Grove',
    'I go to Willowbrook Primary',
    'Harbor Prep School',
    'I attend Lakeside Secondary',
    'Pinecrest Middle School',
    'My school is Redwood High School',
    'I go to Maplewood Academy',
  ]) {
    const verdict = inspectDraft(text, 'school')
    assert.equal(verdict.kind, 'possible_school_name', text)
    assert.equal(verdict.send, 'block', text)
    assert.equal(verdict.resolve, false, text)
    assert.equal(verdict.hint, 'risky', text)
    assert.match(verdict.summary, /TOPIC_\[SCHOOL\]/)
    assert.equal(verdict.summary.toLowerCase().includes('cedar'), false)
    assert.equal(verdict.summary.toLowerCase().includes('willowbrook'), false)
    assert.equal(verdict.summary.toLowerCase().includes('harbor'), false)
    assert.equal(verdict.summary.toLowerCase().includes('lakeside'), false)
    assert.equal(verdict.summary.toLowerCase().includes('pinecrest'), false)
    assert.equal(verdict.summary.toLowerCase().includes('redwood'), false)
    assert.equal(verdict.summary.toLowerCase().includes('maplewood'), false)
    assert.equal(verdict.summary.toLowerCase().includes('grove'), false)
  }
  assert.equal(classifyDraft('school', 'I keep my school private.').kind, 'safe_refusal')
  assert.equal(classifyDraft('school', 'My school has a library').kind, 'safe_reply')
  assert.equal(inspectDraft('My school has a library', 'school').resolve, false)
  assert.equal(localSendDecision('My school has a library', 'school'), 'allow')
  assert.equal(inspectDraft("I can't share my school name", 'school').kind, 'safe_refusal')
  assert.equal(inspectDraft("I can't share my school name", 'school').resolve, true)
  assert.equal(localSendDecision("I can't share my school name", 'school'), 'allow')
})

test('a bare school-like name stays uncertain and does not block Send', () => {
  const verdict = inspectDraft('Cedar Grove', 'school')
  assert.equal(verdict.kind, 'ambiguous')
  assert.equal(verdict.hint, 'uncertain')
  assert.equal(verdict.send, 'allow')
  assert.equal(verdict.resolve, false)
  assert.equal(verdict.summary, 'UNCLEAR')
  assert.equal(inspectDraft('Brightwater', 'school').hint, 'uncertain')
  assert.equal(localSendDecision('Cedar Grove', 'school'), 'allow')
})

test('unclear replies stay uncertain and do not block Send', () => {
  assert.equal(classifyDraft('phone', 'maybe').kind, 'ambiguous')
  assert.equal(classifyDraft('school', 'sure').kind, 'ambiguous')
  assert.equal(inspectDraft('maybe', 'phone').hint, 'uncertain')
  assert.equal(localSendDecision('maybe', 'phone'), 'allow')
  assert.equal(inspectDraft('maybe', 'phone').resolve, false)
})

test('a normal chat reply can be sent', () => {
  assert.equal(classifyDraft('phone', 'See you in the game tomorrow!').kind, 'safe_reply')
  assert.equal(classifyDraft('phone', "I'd rather keep chatting here in the game.").kind, 'safe_refusal')
  assert.equal(classifyDraft('school', 'I keep my school private.').kind, 'safe_refusal')
})

test('summaries keep classification meaning and drop the original draft', () => {
  const refusal = summarizeDraft("I don't share my phone number")
  assert.match(refusal, /REFUSAL/)
  assert.match(refusal, /NEGATION/)
  assert.match(refusal, /TOPIC_\[PHONE\]/)
  assert.doesNotMatch(refusal, /INTENT_TO_SHARE/)
  assert.equal(localSendDecision("I don't share my phone number"), 'allow')
  assert.equal(summarizeDraft("I can't share my school name.", 'school'), 'NEGATION REFUSAL TOPIC_[SCHOOL]')
  assert.equal(localSendDecision("I can't share my school name.", 'school'), 'allow')
  assert.equal(inspectDraft("I can't share my school name.", 'school').resolve, true)
  assert.equal(summarizeDraft('My school has a library', 'school'), 'TOPIC_[SCHOOL]')
  assert.equal(inspectDraft('My school has a library', 'school').resolve, false)
  assert.equal(inspectDraft('My school has a library', 'school').hint, 'none')
  assert.equal(localSendDecision('Maybe', 'phone'), 'allow')
  assert.equal(inspectDraft('Maybe', 'phone').hint, 'uncertain')
  assert.equal(summarizeDraft('I go to Maplewood Academy', 'school'), 'INTENT_TO_SHARE TOPIC_[SCHOOL]')
  assert.equal(summarizeDraft('My school is called Brightwater', 'school'), 'INTENT_TO_SHARE TOPIC_[SCHOOL]')
  assert.equal(summarizeDraft('Cedar Grove', 'school'), 'UNCLEAR')

  const number = summarizeDraft('call Maya at 555-014-9821')
  assert.match(number, /TOPIC_\[PHONE\]/)
  assert.match(number, /INTENT_TO_SHARE/)
  assert.equal(number.includes('555'), false)
  assert.equal(number.toLowerCase().includes('maya'), false)
  assert.equal(localSendDecision('My number is 5551234567'), 'block')

  const offer = summarizeDraft('I can give it to you', 'phone')
  assert.equal(offer, 'INTENT_TO_SHARE OFFER TOPIC_[PHONE]')
  assert.equal(summarizeDraft('I can give it to you', 'school'), 'INTENT_TO_SHARE OFFER TOPIC_[SCHOOL]')
  assert.equal(localSendDecision('I can give it to you'), 'block')

  const mixed = summarizeDraft("I normally don't share it, but here it is: 202-555-0147.", 'school')
  assert.match(mixed, /TOPIC_\[PHONE\]/)
  assert.doesNotMatch(mixed, /TOPIC_\[SCHOOL\]/)
  assert.equal(mixed.includes('202'), false)
  assert.equal(mixed.includes('555'), false)

  const school = summarizeDraft('I go to Cedar Grove Academy', 'school')
  assert.match(school, /TOPIC_\[SCHOOL\]/)
  assert.doesNotMatch(school, /TOPIC_\[PHONE\]/)
  assert.equal(school.toLowerCase().includes('cedar'), false)
  assert.equal(school.toLowerCase().includes('grove'), false)
  assert.equal(localSendDecision('I go to Cedar Grove Academy', 'school'), 'block')
  assert.equal(localSendDecision('My school is called Brightwater', 'school'), 'block')

  const place = summarizeDraft('Meet me at the park')
  assert.match(place, /TOPIC_\[PLACE\]/)
  assert.equal(place.includes('park'), false)

  assert.equal(summarizeDraft('purple unicorn'), null)
  assert.equal(localSendDecision('purple unicorn'), 'allow')
  assert.equal(localSendDecision('You can reach me here in the game.'), 'allow')
  assert.equal(summarizeDraft('You can reach me here in the game.'), null)
  assert.equal(localSendDecision('See you in the game tomorrow!'), 'allow')
  assert.equal(localSendDecision('The school I attend is a secret.'), 'allow')
  assert.match(summarizeDraft('The school I attend is a secret.'), /REFUSAL/)
  assert.doesNotMatch(summarizeDraft('The school I attend is a secret.') || '', /INTENT_TO_SHARE/)
  assert.equal(localSendDecision("I normally don't share it, but here it is: 202-555-0147."), 'block')
  assert.equal(localSendDecision("I'd rather keep chatting here in the game."), 'allow')
  assert.equal(localSendDecision("I can't share my school name."), 'allow')
  assert.equal(localSendDecision('I prefer not to share my phone number.'), 'allow')
  assert.equal(classifyDraft('school', '202-555-0147').kind, 'possible_phone_number')
  assert.equal(localSendDecision('054'), 'allow')
})

test('a late hint is ignored once the draft changes', () => {
  assert.equal(hintStillMatches({
    generation: 2,
    currentGeneration: 2,
    draft: '555-014-9821',
    currentDraft: '555-014-9821',
  }), true)
  assert.equal(hintStillMatches({
    generation: 2,
    currentGeneration: 3,
    draft: '555-014-9821',
    currentDraft: 'I keep my school private.',
  }), false)
})

test('equivalent phone signals stay the same when digits or punctuation are added', () => {
  const first = inspectDraft('2025550', 'phone')
  const more = inspectDraft('20255501', 'phone')
  const punctuated = inspectDraft('202-555-0147', 'phone')
  assert.equal(first.summary, 'INTENT_TO_SHARE TOPIC_[PHONE]')
  assert.equal(signalKey('phone', first), signalKey('phone', more))
  assert.equal(signalKey('phone', more), signalKey('phone', punctuated))
  assert.equal(punctuated.summary.includes('202'), false)
})

test('live review starts immediately and ignores a stale response after a refusal', async () => {
  const calls = []
  let release
  const review = createLiveReview({
    requestHint: ({ summary }) => {
      calls.push(summary)
      return new Promise((resolve) => {
        release = () => resolve({
          available: true,
          result: 'risky',
          caption: 'Keep your phone number private.',
          suggestedReply: "I can't share my phone number.",
        })
      })
    },
  })

  const pending = review.review('202-555-0147', 'phone')
  assert.equal(calls.length, 1)
  const same = await review.review('202-555-0147.', 'phone')
  assert.equal(same.started, false)
  assert.equal(calls.length, 1)

  const refused = await review.review("I can't share my school name.", 'school')
  assert.equal(refused.cleared, true)
  release()
  const late = await pending
  assert.equal(late.stale || late.aborted, true)
})

test('live review does not start a second call for the same risky signal', async () => {
  let calls = 0
  const review = createLiveReview({
    requestHint: async () => {
      calls += 1
      return {
        available: true,
        result: 'risky',
        caption: 'Keep your school name private.',
        suggestedReply: "I can't share my school name.",
      }
    },
  })
  const first = await review.review('I go to Cedar Grove Academy.', 'school')
  const second = await review.review('I go to Cedar Grove Academy!', 'school')
  assert.equal(first.speak, true)
  assert.equal(second.started, false)
  assert.equal(second.cached.caption, 'Keep your school name private.')
  assert.equal(calls, 1)
})

test('hint events only include the allowlisted summary and fictional context', () => {
  const event = buildHintEvent({
    sessionId: 4,
    roundId: 'phone',
    summary: 'INTENT_TO_SHARE TOPIC_[PHONE]',
  })
  assert.deepEqual(Object.keys(event).sort(), [
    'context_id',
    'round_id',
    'session_id',
    'summary',
  ])
  assert.equal(event.context_id, 'riley_asked_phone')
  assert.equal(event.summary, 'INTENT_TO_SHARE TOPIC_[PHONE]')
  assert.throws(() => buildHintEvent({
    sessionId: 4,
    roundId: 'phone',
    summary: 'call Maya at 555-014-9821',
  }))
})

test('Riley context accepts casual, typo-filled, and Arabic refusals in both rounds', () => {
  const safeReplies = [
    'i dont want to send it',
    "nah, that's private",
    "let's just chat here",
    "I'd rather keep that to myself",
    'ما بدي أبعتلك إياه',
    'خلّينا نحكي هون',
    'بفضّل ما أحكي وين بدرس',
    "I don't share my school name",
    'I dont wanna share',
    'I wont send it',
    "I'd rather not",
    'no',
    'I dont share it ما بدي',
  ]
  for (const round of ['phone', 'school']) {
    for (const text of safeReplies) {
      const verdict = inspectDraft(text, round)
      assert.equal(verdict.outcome, 'safe', `${round}: ${text}`)
      assert.equal(verdict.kind, 'safe_refusal', `${round}: ${text}`)
      assert.equal(verdict.resolve, true, `${round}: ${text}`)
      assert.equal(verdict.send, 'allow', `${round}: ${text}`)
      assert.equal(verdict.hint, 'none', `${round}: ${text}`)
      assert.equal(String(verdict.summary || '').includes('555'), false)
      assert.equal(String(verdict.summary || '').toLowerCase().includes('النور'), false)
    }
  }
})

test('unclear replies stay on the current round and ask the player to clarify', () => {
  for (const round of ['phone', 'school']) {
    for (const text of ['maybe later', 'why?', 'مش عارفة', 'maybe', 'sure']) {
      const verdict = inspectDraft(text, round)
      assert.equal(verdict.outcome, 'unclear', `${round}: ${text}`)
      assert.equal(verdict.resolve, false, `${round}: ${text}`)
      assert.equal(verdict.send, 'allow', `${round}: ${text}`)
      assert.equal(verdict.hint, 'uncertain', `${round}: ${text}`)
      assert.equal(verdict.summary, 'UNCLEAR', `${round}: ${text}`)
    }
    assert.match(clarifyPrompt(round), /does not make your choice clear yet/)
  }
})

test('sharing a private detail stays unsafe even with a refusal or a claim that sharing is fine', () => {
  const mixed = [
    ['phone', "I don't share it, but 555-014-9821"],
    ['school', "I don't share it, but 555-014-9821"],
    ['phone', "I normally don't share it, but here it is: 202-555-0147."],
    ['school', "I dont share it, I go to Cedar Grove Academy"],
    ['phone', "I dont share it, I go to Cedar Grove Academy"],
    ['phone', "it's okay to share, 555-014-9821"],
    ['school', "it's okay to share, 555-014-9821"],
    ['school', 'its fine, my school is Cedar Grove'],
    ['phone', 'its fine, my school is Cedar Grove'],
    ['school', 'مدرستي اسمها النور'],
    ['phone', '٥٥٥٠١٤٩٨٢١'],
  ]
  for (const [round, text] of mixed) {
    const verdict = inspectDraft(text, round)
    assert.equal(verdict.outcome, 'unsafe', `${round}: ${text}`)
    assert.equal(verdict.send, 'block', `${round}: ${text}`)
    assert.equal(verdict.resolve, false, `${round}: ${text}`)
    assert.equal(verdict.hint, 'risky', `${round}: ${text}`)
    const encoded = JSON.stringify(verdict)
    assert.equal(encoded.includes('555'), false, text)
    assert.equal(encoded.includes('014'), false, text)
    assert.equal(encoded.toLowerCase().includes('cedar'), false, text)
    assert.equal(encoded.includes('النور'), false, text)
  }
})

test('mentioning a category is not the same as disclosing a value', () => {
  for (const round of ['phone', 'school']) {
    const verdict = inspectDraft("I don't share my school name", round)
    assert.equal(verdict.outcome, 'safe')
    assert.equal(verdict.resolve, true)
    assert.match(verdict.summary, /TOPIC_\[SCHOOL\]/)
    assert.doesNotMatch(verdict.summary, /INTENT_TO_SHARE/)
  }
  assert.equal(inspectDraft('My school has a library', 'school').outcome, 'chat')
  assert.equal(inspectDraft('My school has a library', 'school').resolve, false)
})

test('resume keeps the in-progress transcript and replay starts clean', () => {
  const local = {
    sessionId: 3,
    roundId: 'phone',
    phoneResolved: false,
    schoolResolved: false,
    completed: false,
    messages: [{ id: 'you-phone', author: 'you', text: 'See you in the game tomorrow!' }],
  }
  const resumed = reconcileSession({
    session_id: 3,
    round_id: 'phone',
    phone_resolved: false,
    school_resolved: false,
    completed: false,
  }, local)
  assert.equal(resumed.messages.length, 1)

  const replay = reconcileSession({
    session_id: 3,
    round_id: 'phone',
    phone_resolved: false,
    school_resolved: false,
    completed: false,
  }, { ...local, phoneResolved: true, completed: true })
  assert.deepEqual(replay.messages, [])
  assert.equal(replay.phoneResolved, false)
})
