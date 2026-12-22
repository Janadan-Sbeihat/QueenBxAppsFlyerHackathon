const commonPasswordPattern = /(?:password|qwerty|letmein|welcome|admin|abc123|0123|1234|123456|1111|0000)/i
const predictableSequence = /(?:0123|1234|2345|3456|4567|5678|6789|7890|9876|8765)/
const repeatedCharacters = /(.)\1{2,}/i

function escapePattern(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function containsPersonalInformation(value, parts, personalInfo) {
  return personalInfo.some((item) => {
    const term = String(item).trim().toLowerCase()
    if (!term) return false
    return parts.some((part) => part.toLowerCase() === term) || new RegExp(`(?:^|[^a-z0-9])${escapePattern(term)}(?:$|[^a-z0-9])`, 'i').test(value)
  })
}

export function evaluatePassword(tiles, personalInfo = []) {
  const parts = Array.isArray(tiles) ? tiles.map(String) : []
  const value = parts.join('')
  const lower = value.toLowerCase()
  const words = parts.filter((part) => /[a-z]/i.test(part))
  const distinctWords = new Set(words.map((word) => word.toLowerCase()))
  const classes = new Set(parts.map((part) => /[a-z]/i.test(part) ? 'word' : /\d/.test(part) ? 'number' : 'symbol'))
  const repeatedWords = distinctWords.size !== words.length
  const repeatedTile = new Set(parts.map((part) => part.toLowerCase())).size !== parts.length
  const repeated = repeatedWords || repeatedTile || repeatedCharacters.test(value)
  const common = commonPasswordPattern.test(lower)
  const sequential = predictableSequence.test(lower)
  const personal = containsPersonalInformation(value, parts, personalInfo)
  const long = value.length >= 20
  const varied = classes.size >= 3 && words.length >= 4
  const unique = words.length > 0 && distinctWords.size === words.length && !repeatedTile
  const unpredictable = value.length > 0 && !common && !sequential && !personal
  const secure = long && unique && varied && unpredictable && !repeated
  const score = value.length ? [long, unique, varied, unpredictable, !repeated, !common, !personal].filter(Boolean).length : 0
  const percent = secure ? 100 : Math.round((score / 7) * 84)
  const label = !value ? 'Not started' : secure ? 'Strong' : score >= 4 ? 'Getting stronger' : 'Needs work'
  const feedback = [
    long ? 'Good length.' : 'Add more length.',
    unique ? 'The word tiles are unique.' : 'Remove repeated words or tiles.',
    varied ? 'The phrase uses several unrelated words and tile types.' : 'Use at least four different words, plus a number and a symbol.',
    common || sequential ? 'Avoid common words or number sequences.' : '',
    personal ? 'Avoid details connected to Alex.' : 'It does not use the listed personal clues.',
  ].filter(Boolean).join(' ')

  return { value, length: value.length, long, unique, varied, unpredictable, repeated, common, personal, secure, percent, label, level: secure ? 'strong' : score >= 4 ? 'developing' : 'weak', feedback }
}
