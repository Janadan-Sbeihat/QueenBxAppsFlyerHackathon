export function freshSession() {
  return {
    sessionId: null,
    roundId: 'phone',
    phoneResolved: false,
    schoolResolved: false,
    completed: false,
    messages: [],
  }
}

export function sessionFromServer(server) {
  return {
    sessionId: server.session_id,
    roundId: server.round_id === 'done' ? 'done' : server.round_id,
    phoneResolved: Boolean(server.phone_resolved),
    schoolResolved: Boolean(server.school_resolved),
    completed: Boolean(server.completed),
    messages: [],
  }
}

// Resume an in-progress chat from this browser. A completed server replay starts clean.
export function reconcileSession(server, local) {
  if (!server) return local ? { ...freshSession(), ...local, messages: local.messages || [] } : freshSession()
  const next = sessionFromServer(server)
  if (!local) return next
  const serverReset = !next.phoneResolved && local.phoneResolved
  if (serverReset) return next
  if (local.phoneResolved === next.phoneResolved && local.schoolResolved === next.schoolResolved) {
    next.messages = Array.isArray(local.messages) ? local.messages : []
  }
  return next
}
