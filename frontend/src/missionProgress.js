const storageKey = 'cyber-escape.completedMissionIds'
const playerKey = 'cyber-escape.player'
const badgeNoticeKey = 'cyber-escape.badgeNoticeShown'

// Local copy of progress, used when the backend is unreachable.
export function loadCompletedMissionIds() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (!Array.isArray(saved)) return []
    return [...new Set(saved.filter(id => Number.isInteger(id) && id >= 1 && id <= 5))]
  } catch {
    // Missing access or malformed data should never block a new game.
    return []
  }
}

export function saveCompletedMissionIds(ids) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(ids))
  } catch {
    // The app still tracks progress in memory if browser storage is unavailable.
  }
}

function readShownBadgeNotices() {
  try {
    const saved = JSON.parse(localStorage.getItem(badgeNoticeKey))
    return Array.isArray(saved) ? saved.filter(key => typeof key === 'string') : []
  } catch {
    return []
  }
}

// The reward notice is shown once for each player, on the return from their first Mission 2 clear.
export function hasShownBadgeNotice(playerKey) {
  return readShownBadgeNotices().includes(playerKey)
}

export function markBadgeNoticeShown(playerKey) {
  try {
    const shown = readShownBadgeNotices()
    if (!shown.includes(playerKey)) shown.push(playerKey)
    localStorage.setItem(badgeNoticeKey, JSON.stringify(shown))
  } catch {
    // A missing write still lets this visit show the notice once in memory.
  }
}

async function request(path, { method = 'GET', body, timeoutMs, signal } = {}) {
  const signals = [signal, timeoutMs ? AbortSignal.timeout(timeoutMs) : null].filter(Boolean)
  const response = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: signals.length > 1 ? AbortSignal.any(signals) : signals[0],
  })
  if (!response.ok) {
    const error = new Error(`${method} /api${path} failed with ${response.status}`)
    error.status = response.status
    throw error
  }
  return response.json()
}

function loadSavedPlayer() {
  try {
    const saved = JSON.parse(localStorage.getItem(playerKey))
    return Number.isInteger(saved?.id) && typeof saved.nickname === 'string' ? saved : null
  } catch {
    return null
  }
}

// Resumes the player saved on this device when the nickname matches,
// otherwise creates a new player. Throws if the backend is unreachable.
export async function startPlayer(nickname) {
  const saved = loadSavedPlayer()
  if (saved?.nickname === nickname) {
    try {
      const progress = await request(`/players/${saved.id}/progress`)
      return { id: saved.id, completedMissionIds: progress.completed_mission_ids }
    } catch (error) {
      if (error.status !== 404) throw error
      // The saved player no longer exists (e.g. the database was reset).
    }
  }

  const player = await request('/players', { method: 'POST', body: { nickname } })
  try {
    localStorage.setItem(playerKey, JSON.stringify({ id: player.id, nickname: player.nickname }))
  } catch {
    // Without storage the player simply starts fresh next visit.
  }
  return { id: player.id, completedMissionIds: [] }
}

export function recordMissionAttempt(playerId, missionId, correct) {
  return request(`/players/${playerId}/missions/${missionId}`, {
    method: 'POST',
    body: { correct },
  })
}

export function loadPlayerProgress(playerId) {
  return request(`/players/${playerId}/progress`)
}

export function startSocialHubSession(playerId) {
  return request(`/players/${playerId}/missions/4/session`, { method: 'POST' })
}

export function requestSocialHubHint(playerId, event, timeoutMs, signal) {
  return request(`/players/${playerId}/missions/4/hints`, {
    method: 'POST',
    body: event,
    timeoutMs,
    signal,
  })
}

export function resolveSocialHubRound(playerId, roundId, sessionId) {
  return request(`/players/${playerId}/missions/4/rounds/${roundId}/resolve`, {
    method: 'POST',
    body: { session_id: sessionId, outcome: 'safe_reply' },
  })
}
