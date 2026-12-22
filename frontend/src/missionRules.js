export const playableMissionIds = Object.freeze([1, 2, 3, 4, 5])
export const mission4Score = 200

export function allPlayableMissionsComplete(completedMissionIds) {
  const completed = new Set(completedMissionIds)
  return playableMissionIds.every((missionId) => completed.has(missionId))
}

export function scoreForFailedAttempts(failedAttempts) {
  return Math.max(55, 100 - 15 * Math.max(0, failedAttempts))
}

export function resolveMissionScore({ alreadyCompleted, storedScore, earnedScore }) {
  return alreadyCompleted ? storedScore : earnedScore
}
