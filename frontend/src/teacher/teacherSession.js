const teacherKey = 'cyber-escape.teacher'

export function loadTeacherSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(teacherKey))
    if (Number.isInteger(saved?.id) && typeof saved.sessionToken === 'string' && typeof saved.email === 'string') {
      return saved
    }
    return null
  } catch {
    return null
  }
}

export function saveTeacherSession(teacher) {
  try {
    localStorage.setItem(teacherKey, JSON.stringify({
      id: teacher.id,
      email: teacher.email,
      displayName: teacher.display_name || teacher.displayName,
      sessionToken: teacher.session_token || teacher.sessionToken,
    }))
  } catch {
    // The dashboard can continue in memory if storage is disabled.
  }
}

export function clearTeacherSession() {
  try {
    localStorage.removeItem(teacherKey)
  } catch {
    // Ignore storage failures.
  }
}
