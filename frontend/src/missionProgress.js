const storageKey = 'cyber-escape.completedMissionIds'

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
