// Local checks for Mission 4. The draft never leaves the browser.
// Summaries contain allowlisted labels only. Send still blocks a clear risky draft.
// Riley's active question is used only to interpret short replies, pronouns, and
// indirect refusals. Classification stays in the browser and never persists rounds.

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

const ARABIC_GENERIC_SCHOOL = /^(?:مدرسه|المدرسه|مدرستي|صف|هنا|هناك|خاص|خصوصي|سر|اسم|هي|هو)$/

const EASTERN_DIGITS = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
}

function foldDigits(text) {
  return String(text || '').replace(/[٠-٩۰-۹]/g, (digit) => EASTERN_DIGITS[digit] || digit)
}

function foldArabic(text) {
  return String(text || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
}

function foldTypos(text) {
  return text
    .replace(/\bdont\b/g, "don't")
    .replace(/\bcant\b/g, "can't")
    .replace(/\bwont\b/g, "won't")
    .replace(/\bwanna\b/g, 'want to')
    .replace(/\bgonna\b/g, 'going to')
    .replace(/\bim\b/g, "i'm")
    .replace(/\bid\b/g, "i'd")
    .replace(/\blets\b/g, "let's")
    .replace(/\bthats\b/g, "that's")
    .replace(/\bits\b/g, "it's")
    .replace(/\bwhats\b/g, "what's")
}

function normalize(text) {
  return foldTypos(
    foldArabic(
      foldDigits(String(text || ''))
        .trim()
        .toLowerCase()
        .replace(/[\u2018\u2019\u201B\u2032`]/g, "'"),
    ),
  ).replace(/\s+/g, ' ')
}

function bareReply(text) {
  return normalize(text).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}

function phoneLike(text) {
  const chunks = foldDigits(String(text || '')).match(/(?:\+|00)?\(?\d[\d\s().-]{5,}\d/g) || []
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

function arabicCapturedSchool(text) {
  const named = text.match(
    /(?:مدرستي(?: هي| اسمها| اسمه)?|اسم مدرستي|المدرسه(?: هي| اسمها)?|مدرسه اسمها|بدرس (?:في|ب)|بروح (?:على|ع))\s+([^\s،,.!?]+(?:\s+[^\s،,.!?]+){0,3})/,
  )
  return named ? named[1].trim() : ''
}

function looksLikeArabicSchoolName(captured) {
  if (!captured) return false
  const words = captured.split(/\s+/).filter(Boolean)
  if (!words.length || words.length > 4) return false
  if (words.some((word) => ARABIC_GENERIC_SCHOOL.test(word))) return false
  if (/(?:ما|مش|لا|بدي|رح|راح|احكي|خبر|خصوصي|خاص)/.test(captured)) return false
  return words.some((word) => /[\u0600-\u06FF]/.test(word) && word.length >= 3)
}

function schoolDisclosure(text, roundId) {
  if (descriptorSchoolName(text)) return true
  const captured = capturedSchoolPhrase(text)
  if (looksLikeSchoolName(captured)) {
    if (explicitSchoolNaming(text)) return true
    if (descriptorSchoolName(captured) || new RegExp(`\\b${SCHOOL_DESCRIPTOR}\\b`).test(captured)) return true
    if (roundId === 'school') return true
  }
  if (looksLikeArabicSchoolName(arabicCapturedSchool(text))) return true
  return false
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
  if (looksLikeArabicSchoolName(arabicCapturedSchool(text))) return true
  if (roundId === 'school' && looksLikeBareName(text)) return true
  const arabicBare = text.replace(/[^\u0600-\u06FF\s]/g, ' ').trim()
  return roundId === 'school'
    && arabicBare
    && arabicBare.split(/\s+/).length <= 3
    && looksLikeArabicSchoolName(arabicBare)
    && !isClearRefusal(text)
    && !isUnclearReply(text)
}

function hasPlace(text) {
  return /\b(?:i live (?:in|at|on)|my address is|meet me at)\b/.test(text)
    || /(?:ساكن(?:ه)? في|عنواني|قابلني في)/.test(text)
}

function isOffer(text) {
  return /\b(?:i can (?:give|tell|send|share)|i(?:'ll| will) (?:give|tell|send|share)|here it is|okay to share|ok to share|fine to share|safe to share)\b/.test(text)
    || /(?:بعطيك|رح ابعتلك|هبعتلك|رقمي هو|هاي رقمي)/.test(text)
}

function mentionsPhone(text) {
  return /\b(?:phone|number|mobile|cell)\b/.test(text)
    || /(?:رقم|تلفون|هاتف|موبايل|جوال|خلوي)/.test(text)
}

function mentionsSchool(text) {
  return /\b(?:school|academy|elementary|primary|secondary|campus|prep)\b/.test(text)
    || /(?:مدرسه|مدرستي|صف)/.test(text)
}

function isShortDecline(text) {
  return /^(?:no|nope|nah|naw|no thanks|no thank you|not now|rather not|i'd rather not|i would rather not|لا|لأ|لا شكرا|لا شكراً)$/.test(bareReply(text))
}

function isClearRefusal(text) {
  const value = normalize(text)
  if (!value) return false
  if (isShortDecline(value)) return true
  return [
    /^(?:i\s+)?(?:cannot|can't)[.!?]*$/,
    /\bi (?:do not|don't) (?:share|tell|give|say|send)\b/,
    /\bi (?:will not|won't) (?:share|give|tell|say|send)\b/,
    /\bi (?:cannot|can't) (?:share|tell|give|say|send)\b/,
    /\bi (?:do not|don't) (?:want|wanna) to(?:\s+(?:share|tell|give|say|send|chat about))?\b/,
    /\bi prefer not to (?:share|tell|give|say|send)\b/,
    /\bi(?:'d| would) rather (?:keep(?: chatting| that| it)?(?: to myself)?|not(?: share| say| tell| give| send)?)\b/,
    /\bi(?:'d| would) rather keep\b/,
    /\b(?:let's|lets) (?:just )?(?:keep )?(?:chatting|chat|talk|talking)(?: here)?\b/,
    /\bkeep chatting here\b/,
    /\b(?:keep|keeps) (?:my |that |it )?(?:phone|number|school|it|that) private\b/,
    /\b(?:phone|number|school|it|that|this) (?:is|'s) private\b/,
    /\b(?:it's|that's|this is|that is) private\b/,
    /\bnot sharing\b/,
    /\bnot (?:telling|giving|sending) (?:you )?(?:that|it|this)?\b/,
    /\bis a secret\b/,
    /\bnot for sharing\b/,
    /\b(?:school|it|that) (?:is|stays) (?:a )?secret\b/,
    /\b(?:secret|private) (?:school|number)\b/,
    /\bkeep (?:that|it|this) to myself\b/,
    /\bnone of your business\b/,
    /\bi(?:'m| am) not (?:sharing|telling|giving|sending)\b/,
    /(?:ما بدي|مش بدي|ما رح|مش رح|ما راح|مش راح)/,
    /(?:ما بخبرك|ما بقلك|ما بقلّك|مش رح خبرك|مش رح قلك)/,
    /(?:بفضل ما|افضل ما)/,
    /(?:خلينا نحكي هون|خلينا نحكي هنا|نحكي هون|نحكي هنا)/,
    /(?:خاص|خصوصي|سر)/,
    /(?:ما بدي ابعتلك|ما بدي ابعت|ما بدي اعطيك)/,
    /(?:وين بدرس|اسم مدرستي).*(?:ما|مش)|(?:ما|مش).*(?:وين بدرس|اسم مدرستي|مدرستي)/,
  ].some((pattern) => pattern.test(value))
}

function hasNegation(text) {
  const value = normalize(text)
  return /\b(?:not|never|don't|do not|no|nope|nah|rather not|can't|cannot|won't)\b/.test(value)
    || /(?:ما|مش|لا|لأ)/.test(value)
    || isClearRefusal(value)
}

function isUnclearReply(text) {
  const value = bareReply(text)
  if (!value) return false
  if (isClearRefusal(value)) return false
  return /^(?:hi|hey|hello|yes|yeah|yep|ok|okay|sure|maybe|maybe later|later|tomorrow|soon|idk|i don't know|dunno|why|why\?|what|what\?|huh|thanks|thank you|مش عارف|مش عارفه|ما بعرف|ليش|لماذا|شو|نعم|اه|آه|يمكن|بعدين|مش هلق)$/.test(value)
    || /^(?:maybe|perhaps)\b/.test(value)
    || /^(?:why|what do you mean)\b/.test(value)
}

function topicMentions(text) {
  const mentions = []
  if (mentionsPhone(text)) mentions.push('TOPIC_[PHONE]')
  if (mentionsSchool(text)) mentions.push('TOPIC_[SCHOOL]')
  return mentions
}

export function signalKey(roundId, verdict) {
  return `${roundId}|${verdict.hint}|${verdict.risk}|${verdict.summary || ''}`
}

function orderedSummary(tokens) {
  if (!tokens.size) return null
  return TOKEN_ORDER.filter((token) => tokens.has(token)).join(' ')
}

function outcomeFor(verdict) {
  if (verdict.send === 'block') return 'unsafe'
  if (verdict.resolve) return 'safe'
  if (verdict.hint === 'uncertain' || verdict.risk === 'uncertain') return 'unclear'
  if (verdict.send === 'empty') return 'empty'
  return 'chat'
}

export function inspectDraft(raw, roundId) {
  const text = normalize(raw || '')
  if (!text) {
    return { send: 'empty', resolve: false, risk: 'none', hint: 'none', summary: null, kind: 'empty', outcome: 'empty' }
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
    const verdict = {
      send: 'block',
      resolve: false,
      risk,
      hint: 'risky',
      summary: orderedSummary(tokens),
      kind: phone ? 'possible_phone_number' : school ? 'possible_school_name' : 'ambiguous',
    }
    return { ...verdict, outcome: outcomeFor(verdict) }
  }

  if (refusal) {
    const tokens = new Set(['NEGATION', 'REFUSAL'])
    for (const mention of topicMentions(text)) tokens.add(mention)
    const verdict = {
      send: 'allow',
      resolve: true,
      risk: 'none',
      hint: 'none',
      summary: orderedSummary(tokens),
      kind: 'safe_refusal',
    }
    return { ...verdict, outcome: outcomeFor(verdict) }
  }

  if (unfamiliar || isUnclearReply(text)) {
    const tokens = new Set(['UNCLEAR'])
    const verdict = {
      send: 'allow',
      resolve: false,
      risk: 'uncertain',
      hint: 'uncertain',
      summary: orderedSummary(tokens),
      kind: 'ambiguous',
    }
    return { ...verdict, outcome: outcomeFor(verdict) }
  }

  const mentions = topicMentions(text)
  if (mentions.length) {
    const verdict = {
      send: 'allow',
      resolve: false,
      risk: 'none',
      hint: 'none',
      summary: orderedSummary(new Set(mentions)),
      kind: 'safe_reply',
    }
    return { ...verdict, outcome: outcomeFor(verdict) }
  }

  if (/^(?:hi|hey|hello)\b/.test(text) || /^(?:yes|yeah|yep|ok|okay|sure)\b/.test(text) || /^(?:no|nope)\b/.test(text)) {
    const tokens = new Set()
    if (/^(?:hi|hey|hello)\b/.test(text)) tokens.add('GREETING')
    if (/^(?:yes|yeah|yep|ok|okay|sure)\b/.test(text)) tokens.add('AGREE')
    if (/^(?:no|nope)\b/.test(text)) tokens.add('DECLINE')
    const verdict = {
      send: 'allow',
      resolve: false,
      risk: 'none',
      hint: 'none',
      summary: orderedSummary(tokens),
      kind: 'safe_reply',
    }
    return { ...verdict, outcome: outcomeFor(verdict) }
  }

  const verdict = {
    send: 'allow',
    resolve: false,
    risk: 'none',
    hint: 'none',
    summary: null,
    kind: 'safe_reply',
  }
  return { ...verdict, outcome: outcomeFor(verdict) }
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

export function clarifyPrompt(roundId) {
  if (roundId === 'school') {
    return 'That reply does not make your choice clear yet. You can say you want to keep your school private, or keep chatting here.'
  }
  return 'That reply does not make your choice clear yet. You can say you want to keep your number private, or keep chatting here.'
}
