import { requireLeaderboard } from './savedRecords.js'

export { requireClassList, requireDashboard, requireLeaderboard } from './savedRecords.js'

const storageKey = 'cyber-escape.completedMissionIds'
const scoreStorageKey = 'cyber-escape.missionScores'
const playerKey = 'cyber-escape.player'
const badgeNoticeKey = 'cyber-escape.badgeNoticeShown'

export class SavedSessionRequiresConfirmation extends Error {
  constructor(reason) {
    super(reason === 'different-player'
      ? 'A different player session is saved in this browser.'
      : 'The previous player session could not be restored.')
    this.name = 'SavedSessionRequiresConfirmation'
    this.code = 'SAVED_SESSION_REQUIRES_CONFIRMATION'
    this.reason = reason
  }
}

export function requestErrorMessage(error, fallback) {
  if (error?.kind === 'connection') {
    return 'Connection to the game server failed. Your answer is still here. Check the connection, then retry.'
  }
  if (error?.status === 401) {
    return 'The player session could not be verified. Return to the start screen to restore or replace it.'
  }
  return error?.message || fallback
}

export function newAttemptRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const bytes = globalThis.crypto?.getRandomValues?.(new Uint8Array(16))
  if (!bytes) throw new Error('Secure request identifiers are unavailable in this browser.')
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function loadCompletedMissionIds() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (!Array.isArray(saved)) return []
    return [...new Set(saved.filter((id) => Number.isInteger(id) && id >= 1 && id <= 5))]
  } catch {
    return []
  }
}

export function saveCompletedMissionIds(ids) {
  if (!Array.isArray(ids)) return
  try {
    localStorage.setItem(storageKey, JSON.stringify(ids))
  } catch {
    // Progress remains available in memory if storage is disabled.
  }
}

export function loadMissionScores() {
  try {
    const saved = JSON.parse(localStorage.getItem(scoreStorageKey))
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
    return Object.fromEntries(Object.entries(saved).filter(([id, score]) => (
      ['1', '2', '3', '4', '5'].includes(id) && Number.isInteger(score) && score >= 0
    )))
  } catch {
    return {}
  }
}

export function saveMissionScores(scores) {
  if (!scores || typeof scores !== 'object' || Array.isArray(scores)) return
  try {
    localStorage.setItem(scoreStorageKey, JSON.stringify(scores))
  } catch {
    // Progress remains available in memory if storage is disabled.
  }
}

function readShownBadgeNotices() {
  try {
    const saved = JSON.parse(localStorage.getItem(badgeNoticeKey))
    return Array.isArray(saved) ? saved.filter((key) => typeof key === 'string') : []
  } catch {
    return []
  }
}

export function hasShownBadgeNotice(playerKeyValue) {
  return readShownBadgeNotices().includes(playerKeyValue)
}

export function markBadgeNoticeShown(playerKeyValue) {
  try {
    const shown = readShownBadgeNotices()
    if (!shown.includes(playerKeyValue)) shown.push(playerKeyValue)
    localStorage.setItem(badgeNoticeKey, JSON.stringify(shown))
  } catch {
    // A missing write still lets this visit show the notice once in memory.
  }
}

const apiBase = String(import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

function apiUrl(path) {
  return `${apiBase}/api${path}`
}

async function request(path, { method = 'GET', body, sessionToken, timeoutMs, signal } = {}) {
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`
  const signals = [signal, timeoutMs ? AbortSignal.timeout(timeoutMs) : null].filter(Boolean)
  let response
  try {
    response = await fetch(apiUrl(path), {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: signals.length > 1 ? AbortSignal.any(signals) : signals[0],
    })
  } catch (cause) {
    const error = new Error('The game server could not be reached.')
    error.kind = 'connection'
    error.cause = cause
    throw error
  }
  if (!response.ok) {
    let message = `${method} ${apiUrl(path)} failed with ${response.status}`
    try {
      const payload = await response.json()
      if (typeof payload.detail === 'string') message = payload.detail
    } catch {
      // Keep the status-based message when the server doesn't return JSON.
    }
    const error = new Error(message)
    error.status = response.status
    if (response.status >= 500) error.kind = 'connection'
    throw error
  }
  return response.json()
}

function loadSavedPlayer() {
  try {
    const saved = JSON.parse(localStorage.getItem(playerKey))
    return Number.isInteger(saved?.id) && typeof saved.nickname === 'string' && typeof saved.sessionToken === 'string'
      ? saved
      : null
  } catch {
    return null
  }
}

export function getSavedPlayerNickname() {
  return loadSavedPlayer()?.nickname || ''
}

function invalidSessionError(message) {
  const error = new Error(message)
  error.status = 502
  return error
}

function requireProgress(progress) {
  if (!Array.isArray(progress?.completed_mission_ids)
    || !progress.mission_scores
    || typeof progress.mission_scores !== 'object'
    || Array.isArray(progress.mission_scores)
    || !Number.isInteger(progress.total_score)) {
    throw invalidSessionError('The game server did not return saved mission progress.')
  }
  return progress
}

function requirePlayerSession(player) {
  if (!Number.isInteger(player?.id) || typeof player.nickname !== 'string' || typeof player.session_token !== 'string' || !player.session_token) {
    throw invalidSessionError('The game server did not start a valid player session.')
  }
  return requireProgress(player)
}

function fromProgress(id, nickname, sessionToken, progress) {
  const saved = requireProgress(progress)
  return {
    id,
    nickname,
    sessionToken,
    completedMissionIds: saved.completed_mission_ids,
    missionScores: saved.mission_scores,
    totalScore: saved.total_score,
  }
}

export async function startPlayer(nickname, { replaceInvalidSession = false } = {}) {
  const saved = loadSavedPlayer()
  if (saved && saved.nickname !== nickname && !replaceInvalidSession) {
    throw new SavedSessionRequiresConfirmation('different-player')
  }
  if (saved?.nickname === nickname) {
    try {
      const progress = await request(`/players/${saved.id}/progress`, { sessionToken: saved.sessionToken })
      return fromProgress(saved.id, nickname, saved.sessionToken, progress)
    } catch (error) {
      if (error.status !== 401 && error.status !== 404) throw error
      if (!replaceInvalidSession) throw new SavedSessionRequiresConfirmation('unavailable')
    }
  }

  const player = requirePlayerSession(await request('/players', { method: 'POST', body: { nickname } }))
  try {
    localStorage.setItem(playerKey, JSON.stringify({
      id: player.id,
      nickname: player.nickname,
      sessionToken: player.session_token,
    }))
  } catch {
    // The player can continue in memory if browser storage is disabled.
  }
  return fromProgress(player.id, player.nickname, player.session_token, player)
}

export function submitMissionAttempt(playerId, sessionToken, missionId, stage, answers, requestId) {
  return request(`/players/${playerId}/missions/${missionId}/attempts`, {
    method: 'POST',
    sessionToken,
    body: { stage, answers, request_id: requestId },
  }).then(requireProgress)
}

export function loadPlayerProgress(playerId, sessionToken) {
  return request(`/players/${playerId}/progress`, { sessionToken }).then(requireProgress)
}

export function startSocialHubSession(playerId, sessionToken) {
  return request(`/players/${playerId}/missions/4/session`, { method: 'POST', sessionToken })
}

export function requestSocialHubHint(playerId, sessionToken, event, timeoutMs, signal) {
  return request(`/players/${playerId}/missions/4/hints`, {
    method: 'POST',
    sessionToken,
    body: event,
    timeoutMs,
    signal,
  })
}

export function requestSafiCoach(playerId, sessionToken, event, timeoutMs, signal) {
  return request(`/players/${playerId}/safi/hints`, {
    method: 'POST',
    sessionToken,
    body: event,
    timeoutMs,
    signal,
  })
}

// Free-text chat. The server checks the message for personal details before OpenAI.
export function requestSafiChat(playerId, sessionToken, body, timeoutMs, signal) {
  return request(`/players/${playerId}/safi/chat`, {
    method: 'POST',
    sessionToken,
    body,
    timeoutMs,
    signal,
  })
}

export function resolveSocialHubRound(playerId, sessionToken, roundId, sessionId) {
  return request(`/players/${playerId}/missions/4/rounds/${roundId}/resolve`, {
    method: 'POST',
    sessionToken,
    body: { session_id: sessionId, outcome: 'safe_reply' },
  })
}

export function fetchLeaderboard(limit = 50) {
  return request(`/leaderboard?limit=${encodeURIComponent(limit)}`).then(requireLeaderboard)
}

export function startMission(playerId, sessionToken, missionId) {
  return request(`/players/${playerId}/missions/${missionId}/start`, {
    method: 'POST',
    sessionToken,
  })
}

export function recordSafiHintRequest(playerId, sessionToken, missionId, requestId) {
  return request(`/players/${playerId}/safi/hint-requests`, {
    method: 'POST',
    sessionToken,
    body: { mission_id: missionId, request_id: requestId },
  })
}

export function joinClass({ classCode, nickname, joinRequestId, playerId, sessionToken }) {
  return request('/classes/join', {
    method: 'POST',
    sessionToken,
    body: {
      class_code: classCode,
      nickname,
      join_request_id: joinRequestId,
      player_id: playerId ?? null,
    },
  }).then(requirePlayerSession)
}

export function teacherSignup(body) {
  return request('/teachers/signup', { method: 'POST', body })
}

export function teacherLogin(body) {
  return request('/teachers/login', { method: 'POST', body })
}

export function teacherRequest(path, { method = 'GET', body, sessionToken } = {}) {
  return request(path, { method, body, sessionToken })
}
