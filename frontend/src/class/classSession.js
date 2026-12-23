const classPlayerKey = 'cyber-escape.classPlayer'
const joinRequestKey = 'cyber-escape.classJoinRequest'

export function normalizeClassCode(value) {
  return String(value || '').replace(/\s+/g, '').toUpperCase()
}

export function loadClassPlayer() {
  try {
    const saved = JSON.parse(localStorage.getItem(classPlayerKey))
    if (
      Number.isInteger(saved?.id)
      && typeof saved.nickname === 'string'
      && typeof saved.sessionToken === 'string'
      && Number.isInteger(saved.classId)
    ) {
      return saved
    }
    return null
  } catch {
    return null
  }
}

export function saveClassPlayer(player) {
  try {
    localStorage.setItem(classPlayerKey, JSON.stringify({
      id: player.id,
      nickname: player.nickname,
      sessionToken: player.sessionToken,
      classId: player.classId,
      classTitle: player.classTitle,
      classCode: player.classCode,
    }))
  } catch {
    // Class play can continue in memory if storage is disabled.
  }
}

export function clearClassPlayer() {
  try {
    localStorage.removeItem(classPlayerKey)
  } catch {
    // Ignore storage failures.
  }
}

export function loadJoinRequestId() {
  try {
    const saved = localStorage.getItem(joinRequestKey)
    return saved || null
  } catch {
    return null
  }
}

export function saveJoinRequestId(requestId) {
  try {
    localStorage.setItem(joinRequestKey, requestId)
  } catch {
    // A missing write still lets this visit retry in memory.
  }
}

export function clearJoinRequestId() {
  try {
    localStorage.removeItem(joinRequestKey)
  } catch {
    // Ignore storage failures.
  }
}

export function classJoinErrorMessage(error) {
  if (error?.kind === 'connection') {
    return 'The game server could not be reached. Check the connection, then try joining again.'
  }
  if (error?.status === 404) {
    return 'That class code is invalid or inactive. Ask your teacher for the current code.'
  }
  if (error?.status === 409) {
    return error.message
  }
  if (error?.status === 401) {
    return 'The saved class session could not be verified. Join again with your class code, or restore this browser’s saved session.'
  }
  return error?.message || 'Could not join the class. Please try again.'
}
