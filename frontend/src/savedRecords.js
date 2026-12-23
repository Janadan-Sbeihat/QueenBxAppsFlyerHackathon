function invalidSavedRecord(message) {
  const error = new Error(message)
  error.status = 502
  return error
}

export function requireLeaderboard(rows) {
  if (!Array.isArray(rows)) {
    throw invalidSavedRecord('The game server did not return saved leaderboard scores.')
  }
  return rows.map((row, index) => {
    if (!Number.isInteger(row?.rank)
      || typeof row.nickname !== 'string'
      || !row.nickname
      || !Number.isInteger(row.total_score)
      || !Number.isInteger(row.completed_mission_count)) {
      throw invalidSavedRecord(`The game server returned an incomplete leaderboard row at position ${index + 1}.`)
    }
    return row
  })
}

export function requireClassList(rows) {
  if (!Array.isArray(rows)) {
    throw invalidSavedRecord('The game server did not return saved classes.')
  }
  return rows.map((row) => {
    if (!Number.isInteger(row?.id) || typeof row.title !== 'string' || !row.title) {
      throw invalidSavedRecord('The game server returned an incomplete class list.')
    }
    return row
  })
}

export function requireDashboard(data) {
  const summary = data?.summary
  const status = data?.status
  if (!data?.class
    || !Number.isInteger(data.class.id)
    || typeof data.class.title !== 'string'
    || typeof data.class.join_code !== 'string'
    || !summary
    || !Number.isInteger(summary.joined_students)
    || !Number.isInteger(summary.started_students)
    || !Number.isInteger(summary.finished_students)
    || !Number.isInteger(summary.explicit_hint_requests)
    || !status
    || !Number.isInteger(status.denominator)
    || !Number.isInteger(status.not_started)
    || !Number.isInteger(status.in_progress)
    || !Number.isInteger(status.completed)
    || !Array.isArray(data.missions)
    || !Array.isArray(data.students)
    || typeof data.support?.message !== 'string'
    || typeof data.hint_focus?.message !== 'string') {
    throw invalidSavedRecord('The game server did not return saved class progress.')
  }
  return data
}
