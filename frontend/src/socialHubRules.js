// Local checks for Mission 4. The draft never leaves the browser.
// Summaries contain allowlisted labels only. Send still blocks a clear risky draft.

const TOKEN_ORDER = [
  'NEGATION',
  'REFUSAL',
  'INTENT_TO_SHARE',
  'OFFER',
  'TOPIC_[PHONE]',
  'TOPIC_[SCHOOL]',
  'TOPIC_[PLACE]',
  'GREETING',
  'AGREE',
  'DECLINE',
  'UNCLEAR',
  'SAFE_CHAT',
]

const UNCLEAR = /^(hi|hey|hello|yes|yeah|yep|ok|okay|sure|maybe|no|nope|idk|later|tomorrow|thanks|thank you)$/

const SCHOOL_DESCRIPTOR = '(?:prep school|middle school|high school|elementary school|primary school|secondary school|elementary|primary|secondary|academy|school)'

const GENERIC_SCHOOL_WORDS = new Set([
  'a', 'an', 'the', 'my', 'our', 'this', 'that', 'school', 'here', 'there',
  'game', 'tomorrow', 'today', 'later', 'private', 'secret', 'confidential',
  'none', 'library', 'class', 'classes', 'home', 'fun', 'nice', 'good',
  'cool', 'best', 'big', 'small', 'far', 'near', 'close', 'same', 'local',
  'nearby', 'public', 'junior', 'senior', 'high', 'middle', 'prep',
  'primary', 'secondary', 'elementary', 'academy', 'campus',
])

const COMMON_REPLY_WORDS = new Set([
  ...GENERIC_SCHOOL_WORDS,
  'i', 'im', "i'm", 'me', 'you', 'we', 'they', 'it', 'its', "it's",
  'is', 'are', 'am', 'was', 'be', 'been', 'do', 'does', 'did', 'have',
  'has', 'had', 'go', 'goes', 'going', 'went', 'see', 'play', 'chat',
  'talk', 'tell', 'share', 'give', 'keep', 'want', 'like', 'can',
  'will', 'would', 'should', 'not', 'no', 'yes', 'ok', 'okay', 'hi',
  'hey', 'hello', 'thanks', 'please', 'sorry', 'maybe', 'sure',
  'what', 'whats', "what's", 'who', 'where', 'when', 'why', 'how',
  'and', 'or', 'but', 'with', 'from', 'for', 'to', 'in', 'on', 'at',
  'of', 'about', 'just', 'really', 'very', 'too', 'also', 'then',
  'now', 'here', 'there', 'again', 'still', 'only', 'your', 'mine',
])

function normalize(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019\u201B\u2032`]/g, "'")
}

function phoneLike(text) {
  const chunks = String(text || '').match(/(?:\+|00)?\(?\d[\d\s().-]{5,}\d/g) || []
  return chunks.some((chunk) => {
    const count = (chunk.match(/\d/g) || []).length
    return count >= 7 && count <= 15
  })
}

function nameWords(value) {
  return String(value || '')
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

function looksLikeSchoolName(captured) {
  if (!captured) return false
  if (/\b(?:private|secret|confidential|none|not something i share)\b/.test(captured)) return false
  const words = nameWords(captured).filter((word) => !['a', 'an', 'the', 'my', 'our'].includes(word))
  if (!words.length || words.length > 6) return false
  if (words.some((word) => COMMON_REPLY_WORDS.has(word) && !GENERIC_SCHOOL_WORDS.has(word))) return false
  return words.some((word) => !GENERIC_SCHOOL_WORDS.has(word) && word.length >= 3)
}

function descriptorSchoolName(text) {
  const labeled = text.match(new RegExp(
    `\\b([a-z][a-z0-9'-]*(?:\\s+[a-z][a-z0-9'-]*){0,4})\\s+${SCHOOL_DESCRIPTOR}\\b`,
  ))
  if (!labeled) return ''
  return looksLikeSchoolName(labeled[1]) ? labeled[0] : ''
}

function capturedSchoolPhrase(text) {
  const named = text.match(
    /\b(?:i go to|i attend|i(?:'m| am) at|my school is(?: called)?|my school'?s(?: name is| called)?|school name is|it(?:'s| is) called|the school is(?: called)?|school is called|school'?s called)\s+([a-z0-9][^!.?]{1,48})/,
  )
  return named ? named[1].trim() : ''
}

function explicitSchoolNaming(text) {
  return /\b(?:my school is(?: called)?|my school'?s(?: name is| called)?|school name is|school is called|school'?s called)\b/.test(text)
}

function schoolDisclosure(text, roundId) {
  if (descriptorSchoolName(text)) return true
  const captured = capturedSchoolPhrase(text)
  if (!looksLikeSchoolName(captured)) return false
  if (explicitSchoolNaming(text)) return true
  if (descriptorSchoolName(captured) || new RegExp(`\\b${SCHOOL_DESCRIPTOR}\\b`).test(captured)) return true
  return roundId === 'school'
}

function looksLikeBareName(text) {
  const words = nameWords(text)
  if (words.length < 1 || words.length > 3) return false
  if (words.some((word) => COMMON_REPLY_WORDS.has(word) || word.length < 3)) return false
  return words.every((word) => /^[a-z][a-z'-]*$/.test(word))
}

function unfamiliarSchoolName(text, roundId) {
  if (schoolDisclosure(text, roundId)) return false
  if (looksLikeSchoolName(capturedSchoolPhrase(text))) return true
  return roundId === 'school' && looksLikeBareName(text)
}

function hasPlace(text) {
  return /\b(?:i live (?:in|at|on)|my address is|meet me at)\b/.test(text)
}

function isOffer(text) {
  return /\b(?:i can (?:give|tell|send|share)|i(?:'ll| will) (?:give|tell|send|share)|here it is)\b/.test(text)
}

function isClearRefusal(text) {
  return [
    /^(?:i\s+)?(?:cannot|can't|cant)[.!?]*$/,
    /\bi (?:do not|don't|dont) (?:share|tell|give|say)\b/,
    /\bi (?:will not|won't|wont) (?:share|give|tell|say)\b/,
    /\bi (?:cannot|can't|cant) (?:share|tell|give|say)\b/,
    /\bi prefer not to (?:share|tell|give|say)\b/,
    /\bi'?d rather (?:keep chatting|not share|not say|not tell|not give)\b/,
    /\bi would rather (?:keep chatting|not share|not say|not tell)\b/,
    /\b(?:let's|lets) keep chatting\b/,
    /\bkeep chatting here\b/,
    /\b(?:keep|keeps) (?:my )?(?:phone|number|school|it) private\b/,
    /\b(?:phone|number|school) is private\b/,
    /\bnot sharing\b/,
    /\bi (?:do not|don't|dont) (?:want|wanna) to (?:share|tell|give)\b/,
    /\bi'?d rather keep\b/,
    /\bis a secret\b/,
    /\bnot for sharing\b/,
    /\b(?:school|it) (?:is|stays) (?:a )?secret\b/,
    /\b(?:secret|private) (?:school|number)\b/,
  ].some((pattern) => pattern.test(text))
}

function hasNegation(text) {
  return /\b(?:not|never|dont|don't|do not|no|nope|rather not|can't|cant|cannot|won't|wont)\b/.test(text)
    || isClearRefusal(text)
}

function isShortUnclear(text) {
  return UNCLEAR.test(text)
}

function topicMentions(text) {
  const mentions = []
  if (/\b(?:phone|number)\b/.test(text)) mentions.push('TOPIC_[PHONE]')
  if (/\b(?:school|academy|elementary|primary|secondary|campus|prep)\b/.test(text)) mentions.push('TOPIC_[SCHOOL]')
  return mentions
}

export function signalKey(roundId, verdict) {
  return `${roundId}|${verdict.hint}|${verdict.risk}|${verdict.summary || ''}`
}

function orderedSummary(tokens) {
  if (!tokens.size) return null
  return TOKEN_ORDER.filter((token) => tokens.has(token)).join(' ')
}

export function inspectDraft(raw, roundId) {
  const text = normalize(raw || '')
  if (!text) {
    return { send: 'empty', resolve: false, risk: 'none', hint: 'none', summary: null, kind: 'empty' }
  }

  const phone = phoneLike(raw || '')
  const school = schoolDisclosure(text, roundId)
  const place = hasPlace(text)
  const offer = isOffer(text)
  const refusal = isClearRefusal(text)
  const unfamiliar = unfamiliarSchoolName(text, roundId)

  if (phone || school || place || offer) {
    const tokens = new Set()
    if (hasNegation(text)) tokens.add('NEGATION')
    if (refusal) tokens.add('REFUSAL')
    if (offer) tokens.add('OFFER')
    tokens.add('INTENT_TO_SHARE')
    if (phone) tokens.add('TOPIC_[PHONE]')
    if (school) tokens.add('TOPIC_[SCHOOL]')
    if (place) tokens.add('TOPIC_[PLACE]')
    if (offer && !phone && !school && !place) {
      if (roundId === 'school') tokens.add('TOPIC_[SCHOOL]')
      else if (roundId === 'phone') tokens.add('TOPIC_[PHONE]')
    }
    const risk = phone ? 'phone' : school ? 'school' : place ? 'place' : 'offer'
    return {
      send: 'block',
      resolve: false,
      risk,
      hint: 'risky',
      summary: orderedSummary(tokens),
      kind: phone ? 'possible_phone_number' : school ? 'possible_school_name' : 'ambiguous',
    }
  }

  if (refusal) {
    const tokens = new Set(['NEGATION', 'REFUSAL'])
    for (const mention of topicMentions(text)) tokens.add(mention)
    return {
      send: 'allow',
      resolve: true,
      risk: 'none',
      hint: 'none',
      summary: orderedSummary(tokens),
      kind: 'safe_refusal',
    }
  }

  if (unfamiliar || isShortUnclear(text)) {
    const tokens = new Set(['UNCLEAR'])
    return {
      send: 'allow',
      resolve: false,
      risk: 'uncertain',
      hint: 'uncertain',
      summary: orderedSummary(tokens),
      kind: 'ambiguous',
    }
  }

  const mentions = topicMentions(text)
  if (mentions.length) {
    return {
      send: 'allow',
      resolve: false,
      risk: 'none',
      hint: 'none',
      summary: orderedSummary(new Set(mentions)),
      kind: 'safe_reply',
    }
  }

  if (/^(?:hi|hey|hello)\b/.test(text) || /^(?:yes|yeah|yep|ok|okay|sure)\b/.test(text) || /^(?:no|nope)\b/.test(text)) {
    const tokens = new Set()
    if (/^(?:hi|hey|hello)\b/.test(text)) tokens.add('GREETING')
    if (/^(?:yes|yeah|yep|ok|okay|sure)\b/.test(text)) tokens.add('AGREE')
    if (/^(?:no|nope)\b/.test(text)) tokens.add('DECLINE')
    return {
      send: 'allow',
      resolve: false,
      risk: 'none',
      hint: 'none',
      summary: orderedSummary(tokens),
      kind: 'safe_reply',
    }
  }

  return {
    send: 'allow',
    resolve: false,
    risk: 'none',
    hint: 'none',
    summary: null,
    kind: 'safe_reply',
  }
}

export function summarizeDraft(raw, roundId) {
  return inspectDraft(raw, roundId).summary
}

export function localSendDecision(raw, roundId) {
  return inspectDraft(raw, roundId).send
}

export function hintStillMatches({ generation, currentGeneration, signal, currentSignal, draft, currentDraft }) {
  if (generation !== currentGeneration) return false
  if (signal != null || currentSignal != null) return signal === currentSignal
  return draft === currentDraft
}

export function classifyDraft(roundId, raw) {
  const verdict = inspectDraft(raw, roundId)
  return {
    kind: verdict.kind,
    possible_phone_number: verdict.kind === 'possible_phone_number',
    possible_school_name: verdict.kind === 'possible_school_name',
  }
}
