import { useState } from 'react'
import BackButton from '../BackButton.jsx'
import { joinClass, loadPlayerProgress, newAttemptRequestId } from '../missionProgress.js'
import {
  classJoinErrorMessage,
  clearJoinRequestId,
  loadClassPlayer,
  loadJoinRequestId,
  normalizeClassCode,
  saveClassPlayer,
  saveJoinRequestId,
} from './classSession.js'
import './JoinClass.css'

export default function JoinClass({ heading, skyline, onBack, onJoined, restoreError = '', onRetryRestore = null }) {
  const saved = loadClassPlayer()
  const [classCode, setClassCode] = useState(saved?.classCode || '')
  const [nickname, setNickname] = useState(saved?.nickname || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const playerName = nickname.trim()

  async function restoreSavedSession() {
    if (!saved) return
    setBusy(true)
    setError('')
    try {
      const progress = await loadPlayerProgress(saved.id, saved.sessionToken)
      onJoined({
        ...saved,
        completedMissionIds: progress.completed_mission_ids,
        missionScores: progress.mission_scores,
        totalScore: progress.total_score,
        restored: true,
      })
    } catch (restoreError) {
      setError(classJoinErrorMessage(restoreError))
    } finally {
      setBusy(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    const code = normalizeClassCode(classCode)
    if (!code || !playerName || busy) return
    setBusy(true)
    setError('')
    const requestId = loadJoinRequestId() || newAttemptRequestId()
    saveJoinRequestId(requestId)
    try {
      const player = await joinClass({
        classCode: code,
        nickname: playerName,
        joinRequestId: requestId,
        playerId: saved && normalizeClassCode(saved.classCode) === code ? saved.id : undefined,
        sessionToken: saved && normalizeClassCode(saved.classCode) === code ? saved.sessionToken : undefined,
      })
      const next = {
        id: player.id,
        nickname: player.nickname,
        sessionToken: player.session_token,
        classId: player.class_id,
        classTitle: player.class_title,
        classCode: player.class_code,
        completedMissionIds: player.completed_mission_ids,
        missionScores: player.mission_scores,
        totalScore: player.total_score,
        restored: player.restored,
      }
      saveClassPlayer(next)
      clearJoinRequestId()
      onJoined(next)
    } catch (joinError) {
      setError(classJoinErrorMessage(joinError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="join-class-screen">
      {skyline}
      <BackButton onBack={onBack} />
      <div className="join-class-column">
        {heading}
        <form className="join-class-card" aria-labelledby="join-class-title" onSubmit={submit}>
          <h2 id="join-class-title">Join a Class</h2>
          <p>
            Enter the class code from your teacher. Class play uses a separate session,
            so any solo progress already saved on this browser stays as it is.
          </p>
          <label htmlFor="class-code">Class code</label>
          <div className="join-class-field">
            <input
              id="class-code"
              autoFocus
              autoComplete="off"
              spellCheck="false"
              value={classCode}
              onChange={(event) => setClassCode(event.target.value)}
              placeholder="e.g. K7M2QP"
            />
          </div>
          <label htmlFor="class-nickname">Nickname</label>
          <div className="join-class-field">
            <span>Cyber</span>
            <input
              id="class-nickname"
              autoComplete="off"
              maxLength={20}
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              placeholder="e.g. Luna"
            />
          </div>
          {(restoreError || error) && <aside className="backend-startup-error" role="alert"><span>{restoreError || error}</span></aside>}
          <div className={`join-class-actions${saved ? ' join-class-actions-saved' : ''}`}>
            <button className="game-button join-class-primary" type="submit" disabled={!normalizeClassCode(classCode) || !playerName || busy}>
              {busy ? 'Joining...' : 'Join Class'}
            </button>
            {saved && (
              <button className="game-button join-class-secondary" type="button" disabled={busy} onClick={restoreError && onRetryRestore ? onRetryRestore : restoreSavedSession}>
                {restoreError ? 'Retry saved session' : 'Continue saved session'}
              </button>
            )}
          </div>
          {saved && (
            <p className="join-class-saved" role="status">
              Saved player Cyber {saved.nickname}
              {saved.classTitle ? ` in ${saved.classTitle}` : ''}.
            </p>
          )}
        </form>
      </div>
    </main>
  )
}
