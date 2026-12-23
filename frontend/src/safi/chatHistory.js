// Decides which earlier chat turns are sent with the next message.
// The server rechecks them too; this keeps blocked text from being sent again at all.

export const HISTORY_TURNS = 6

// Notices whose exchange stays out of the history.
const EXCLUDED_NOTICES = new Set(['personal_info', 'unsafe', 'trusted_adult'])

export function buildHistory(messages) {
  return messages
    .filter((message) => message.inHistory)
    .slice(-HISTORY_TURNS)
    .map(({ role, content }) => ({ role, content }))
}

// Returns the updated message list after a server reply.
export function applyReply(messages, userMessageId, reply) {
  const keep = reply.available && !EXCLUDED_NOTICES.has(reply.notice)
  const updated = messages.map((message) =>
    message.id === userMessageId
      ? { ...message, inHistory: keep, blocked: reply.notice === 'personal_info' }
      : message,
  )
  return [...updated, {
    id: `${userMessageId}-reply`,
    role: 'assistant',
    content: reply.reply,
    notice: reply.notice || null,
    inHistory: keep,
  }]
}

// Returns the updated message list when the request failed.
export function applyFailure(messages, userMessageId, text) {
  const updated = messages.map((message) =>
    message.id === userMessageId ? { ...message, inHistory: false } : message,
  )
  return [...updated, {
    id: `${userMessageId}-reply`,
    role: 'assistant',
    content: text,
    notice: null,
    inHistory: false,
  }]
}
