import { useEffect, useRef, useState } from 'react'
import BackButton from './BackButton.jsx'
import './App.css'
import SafiAvatar from './SafiAvatar.jsx'
import safiName from './assets/safi-name.png'
import queenBLogo from './assets/queenb-logo.svg'
import appsFlyerLogo from './assets/appsflyer-logo.svg'
import MissionMap from './MissionMap.jsx'
import MissionCity from './MissionCity.jsx'
import Mission1 from './Mission1.jsx'
import Mission2 from './Mission2.jsx'
import Mission3 from './Mission3.jsx'
import Mission4 from './Mission4.jsx'
import Mission5 from './Mission5.jsx'
import CyberEscapeComplete from './CyberEscapeComplete.jsx'
import SafiChat from './safi/SafiChat.jsx'
import { allPlayableMissionsComplete, resolveMissionScore } from './missionRules.js'
import {
  hasShownBadgeNotice,
  loadCompletedMissionIds,
  loadMissionScores,
  loadPlayerProgress,
  markBadgeNoticeShown,
  saveCompletedMissionIds,
  saveMissionScores,
  submitMissionAttempt as postMissionAttempt,
  newAttemptRequestId,
  fetchLeaderboard,
  requestErrorMessage,
  SavedSessionRequiresConfirmation,
  getSavedPlayerNickname,
  startPlayer,
  startMission,
} from './missionProgress.js'
import JoinClass from './class/JoinClass.jsx'
import { loadClassPlayer } from './class/classSession.js'
import TeacherApp from './teacher/TeacherApp.jsx'
import './class/JoinClass.css'

const missionScreens = { 1: Mission1, 2: Mission2, 3: Mission3, 4: Mission4, 5: Mission5 }

function IntroSkyline() {
  return (
    <div className="intro-skyline" aria-hidden="true">
      <MissionCity />
    </div>
  )
}

function GameHeading() {
  return (
    <header className="welcome-heading">
      <div className="welcome-crest">
        <svg className="welcome-lock" aria-hidden="true" viewBox="0 0 24 24">
          <path d="M6 11V8a6 6 0 0 1 12 0v3" fill="none" stroke="#c7faff" strokeWidth="3" />
          <rect x="3" y="9" width="18" height="14" rx="3" fill="#ffd85b" />
          <path d="M12 15v3" stroke="#543778" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <h1 id="game-title">Cyber<br />Escape</h1>
      </div>
      <p className="welcome-tagline">A Safe Internet Adventure</p>
    </header>
  )
}

export default function App() {
  const mission5TestRequested = import.meta.env.DEV && new URLSearchParams(window.location.search).get('mission5Test') === '1'
  const [mission5TestMode, setMission5TestMode] = useState(mission5TestRequested)
  const [showNameScreen, setShowNameScreen] = useState(false)
  const [showJoinScreen, setShowJoinScreen] = useState(() => window.location.hash === '#/join')
  const [showTeacher, setShowTeacher] = useState(() => window.location.hash === '#/teacher')
  const [showMissionMap, setShowMissionMap] = useState(false)
  const [classSession, setClassSession] = useState(null)
  const [classSync, setClassSync] = useState({ state: 'idle', message: '' })
  const pendingMissionStart = useRef(null)
  const [showFinalScreen, setShowFinalScreen] = useState(false)
  const [nickname, setNickname] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [activeMission, setActiveMission] = useState(0)
  const [completedMissionIds, setCompletedMissionIds] = useState(loadCompletedMissionIds)
  const [missionScores, setMissionScores] = useState(loadMissionScores)
  const [totalScore, setTotalScore] = useState(() => Object.values(loadMissionScores()).reduce((total, score) => total + score, 0))
  const [playerId, setPlayerId] = useState(null)
  const [sessionToken, setSessionToken] = useState(null)
  const [starting, setStarting] = useState(false)
  const [startupError, setStartupError] = useState('')
  const [restoreConfirmation, setRestoreConfirmation] = useState(false)
  const [offlineMode, setOfflineMode] = useState(false)
  const [progressError, setProgressError] = useState('')
  const [progressReady, setProgressReady] = useState(true)
  const [classRestoreError, setClassRestoreError] = useState('')
  const [showBadgeNotice, setShowBadgeNotice] = useState(false)
  const mission2FirstClear = useRef(false)
  const startupInProgress = useRef(false)
  const attemptRequestIds = useRef(new Map())

  function exitMission5TestMode() {
    const url = new URL(window.location.href)
    url.searchParams.delete('mission5Test')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    setMission5TestMode(false)
  }

  const startButton = useRef(null)
  const infoDialog = useRef(null)
  const nameActions = useRef(null)
  const playerName = nickname.trim()

  useEffect(() => {
    if (!restoreConfirmation) return
    nameActions.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [restoreConfirmation, startupError])

  useEffect(() => {
    function syncHash() {
      setShowTeacher(window.location.hash === '#/teacher')
      setShowJoinScreen(window.location.hash === '#/join')
    }
    window.addEventListener('hashchange', syncHash)
    return () => window.removeEventListener('hashchange', syncHash)
  }, [])

  useEffect(() => {
    const savedClass = loadClassPlayer()
    if (!savedClass || window.location.hash === '#/teacher') return
    loadPlayerProgress(savedClass.id, savedClass.sessionToken).then((progress) => {
      setClassSession(savedClass)
      setPlayerId(savedClass.id)
      setSessionToken(savedClass.sessionToken)
      setNickname(savedClass.nickname)
      applyProgress(progress.completed_mission_ids, progress.mission_scores, progress.total_score, true)
      setConfirmed(true)
      setShowJoinScreen(false)
      setShowMissionMap(true)
      setShowFinalScreen(allPlayableMissionsComplete(progress.completed_mission_ids))
      setClassSync({ state: 'synced', message: 'Classroom progress is synced.' })
      setClassRestoreError('')
      setProgressError('')
      setProgressReady(true)
    }).catch((error) => {
      setClassRestoreError(requestErrorMessage(error, 'Saved class progress could not be loaded. Check the connection, then try again.'))
      setShowJoinScreen(true)
    })
  }, [])

  function returnToWelcome() {
    setConfirmed(false)
    setShowNameScreen(false)
    setShowJoinScreen(false)
    setShowTeacher(false)
    setClassSession(null)
    setStartupError('')
    setRestoreConfirmation(false)
    window.location.hash = ''
    requestAnimationFrame(() => startButton.current?.focus())
  }

  async function startOnlinePlayer(replaceInvalidSession = false, nicknameOverride = null) {
    const name = (nicknameOverride ?? playerName).trim()
    if (!name || startupInProgress.current) return

    startupInProgress.current = true
    setStarting(true)
    setStartupError('')
    try {
      const player = await startPlayer(name, { replaceInvalidSession })
      setPlayerId(player.id)
      setSessionToken(player.sessionToken)
      setCompletedMissionIds(player.completedMissionIds)
      setMissionScores(player.missionScores)
      setTotalScore(player.totalScore)
      setOfflineMode(false)
      setRestoreConfirmation(false)
      saveCompletedMissionIds(player.completedMissionIds)
      saveMissionScores(player.missionScores)
      setConfirmed(true)
      setShowNameScreen(false)
      setShowMissionMap(true)
      setShowFinalScreen(allPlayableMissionsComplete(player.completedMissionIds))
      setProgressError('')
      setProgressReady(true)
    } catch (error) {
      setStartupError(requestErrorMessage(error, 'Could not start the game. Please try again.'))
      setRestoreConfirmation(error instanceof SavedSessionRequiresConfirmation)
    } finally {
      startupInProgress.current = false
      setStarting(false)
    }
  }

  function confirmName(event) {
    event.preventDefault()
    if (restoreConfirmation) {
      const savedNickname = getSavedPlayerNickname()
      if (savedNickname) {
        setNickname(savedNickname)
        startOnlinePlayer(false, savedNickname)
        return
      }
    }
    startOnlinePlayer()
  }

  function continueOffline() {
    setPlayerId(null)
    setSessionToken(null)
    setOfflineMode(true)
    setStartupError('')
    setRestoreConfirmation(false)
    setConfirmed(true)
    setShowNameScreen(false)
    setShowMissionMap(true)
    setShowFinalScreen(allPlayableMissionsComplete(completedMissionIds))
    setProgressError('')
    setProgressReady(true)
  }

  function returnToMissionMap() {
    mission2FirstClear.current = false
    setShowFinalScreen(false)
    setActiveMission(0)
    refreshSavedProgress()
  }

  function returnFromMission5() {
    setActiveMission(0)
    setShowFinalScreen(allPlayableMissionsComplete(completedMissionIds))
  }

  function badgeNoticePlayerKey() {
    if (Number.isInteger(playerId)) return `id:${playerId}`
    return playerName ? `name:${playerName.toLowerCase()}` : 'local'
  }

  function returnFromMission2() {
    const playerKey = badgeNoticePlayerKey()
    if (mission2FirstClear.current && !hasShownBadgeNotice(playerKey)) {
      markBadgeNoticeShown(playerKey)
      setShowBadgeNotice(true)
    }
    mission2FirstClear.current = false
    setActiveMission(0)
    refreshSavedProgress()
  }

  function applyProgress(ids, scores, nextTotal, classMode = Boolean(classSession)) {
    const nextIds = Array.isArray(ids) ? ids : []
    const nextScores = scores && typeof scores === 'object' && !Array.isArray(scores) ? scores : {}
    const total = Number.isInteger(nextTotal)
      ? nextTotal
      : Object.values(nextScores).reduce((sum, score) => sum + score, 0)
    setCompletedMissionIds(nextIds)
    setMissionScores(nextScores)
    setTotalScore(total)
    if (!classMode) {
      saveCompletedMissionIds(nextIds)
      saveMissionScores(nextScores)
    }
  }

  function refreshSavedProgress() {
    if (!playerId || !sessionToken) return Promise.resolve(null)
    return loadPlayerProgress(playerId, sessionToken).then((progress) => {
      applyProgress(progress.completed_mission_ids, progress.mission_scores, progress.total_score)
      setProgressError('')
      setProgressReady(true)
      return progress
    }).catch((error) => {
      setProgressError(requestErrorMessage(error, 'Saved mission progress could not be loaded. Check the connection, then retry.'))
      setProgressReady(false)
      return null
    })
  }

  async function recordResult(correct, attemptResult = null) {
    if (activeMission === 4) {
      if (!correct) return null
      if (playerId && sessionToken) {
        return refreshSavedProgress()
      }
      if (completedMissionIds.includes(4)) return { mission_scores: missionScores, total_score: totalScore }
      const updated = [...completedMissionIds, 4]
      const scores = { ...missionScores, 4: 200 }
      applyProgress(updated, scores, Object.values(scores).reduce((total, score) => total + score, 0))
      return { mission_scores: scores, total_score: Object.values(scores).reduce((total, score) => total + score, 0) }
    }

    if (playerId) return
    if (!correct || completedMissionIds.includes(activeMission)) return

    const updated = [...completedMissionIds, activeMission]
    const earnedScore = Number.isInteger(attemptResult?.mission_score) ? attemptResult.mission_score : 0
    const missionScore = resolveMissionScore({ alreadyCompleted: completedMissionIds.includes(activeMission), storedScore: missionScores[activeMission] ?? 0, earnedScore })
    const scores = { ...missionScores, [activeMission]: missionScore }
    applyProgress(updated, scores, Object.values(scores).reduce((total, score) => total + score, 0))

    if (activeMission === 2) mission2FirstClear.current = true
  }

  function recordSuccess(attemptResult) {
    recordResult(true, attemptResult)
  }

  async function submitAttempt(stage, answers) {
    if (!playerId) return null
    if (!sessionToken) {
      const error = new Error('The player session could not be verified. Return to the start screen to restore or replace it.')
      error.status = 401
      throw error
    }
    const key = `${activeMission}:${stage}`
    const payload = JSON.stringify(answers)
    const pending = attemptRequestIds.current.get(key)
    const requestId = pending?.payload === payload ? pending.requestId : newAttemptRequestId()
    attemptRequestIds.current.set(key, { requestId, payload })
    const result = await postMissionAttempt(playerId, sessionToken, activeMission, stage, answers, requestId)
    attemptRequestIds.current.delete(key)
    applyProgress(result.completed_mission_ids, result.mission_scores, result.total_score)
    if (result.mission_completed && activeMission === 2) mission2FirstClear.current = true
    return result
  }

  async function recordMissionStart(id) {
    if (!playerId || !sessionToken) return
    setClassSync({ state: 'pending', message: 'Saving classroom progress…' })
    try {
      await startMission(playerId, sessionToken, id)
      pendingMissionStart.current = null
      if (classSession) setClassSync({ state: 'synced', message: 'Classroom progress is synced.' })
      else setClassSync({ state: 'idle', message: '' })
    } catch (error) {
      pendingMissionStart.current = id
      setClassSync({
        state: 'failed',
        message: requestErrorMessage(error, 'Classroom progress has not synced yet.'),
      })
    }
  }

  function selectMission(id) {
    if (progressError || !progressReady) return
    if (missionScreens[id]) {
      setActiveMission(id)
      recordMissionStart(id)
    } else infoDialog.current.showModal()
  }

  if (mission5TestMode) {
    return <Mission5
      testMode
      onBack={exitMission5TestMode}
      onSuccess={() => {}}
      completedMissionIds={[1, 2, 3, 4]}
      totalScore={400}
    />
  }

  if (showFinalScreen && !activeMission) {
    return <CyberEscapeComplete nickname={playerName} totalScore={totalScore} onMap={returnToMissionMap} fetchLeaderboard={fetchLeaderboard} />
  }

  function openBadgeNotice() {
    setShowBadgeNotice(false)
    setActiveMission(3)
  }

  const badgeNotice = showBadgeNotice ? (
    <aside className="badge-notice" role="status">
      <div className="badge-notice-heading">
        <span className="badge-notice-icon" aria-hidden="true">
          <svg viewBox="0 0 64 64">
            <path d="M32 4 54 13v16c0 15-9 25-22 31C19 54 10 44 10 29V13Z" fill="#ffe27a" stroke="#fff4b8" strokeWidth="3" />
            <path d="M32 16.5 35.2 23l7 .6-5.3 4.6 1.6 6.8L32 31.4l-6.5 3.6 1.6-6.8-5.3-4.6 7-.6Z" fill="#7a3ad6" />
          </svg>
        </span>
        <div>
          <p className="badge-notice-title">Your new profile badge is ready!</p>
          <p className="badge-notice-subtitle">You unlocked it by completing Mission 2.</p>
        </div>
        <button className="badge-notice-dismiss" type="button" aria-label="Dismiss" onClick={() => setShowBadgeNotice(false)}>
          ×
        </button>
      </div>
      <button className="badge-notice-cta" type="button" onClick={openBadgeNotice}>
        View My Badge
      </button>
    </aside>
  ) : null

  // Clicking any picture of Safi opens the chat. It wraps both the map and the missions at
  // the same place in the tree, so the conversation survives navigation. Without a server
  // session (offline mode) it stays off.
  const withSafiChat = (screen) => (
    <SafiChat playerId={playerId} sessionToken={sessionToken} missionId={activeMission || null}>
      {screen}
    </SafiChat>
  )

  const ActiveMission = missionScreens[activeMission]
  if (ActiveMission) {
    return withSafiChat(
      <>
        <ActiveMission
          onBack={activeMission === 2 ? returnFromMission2 : activeMission === 5 ? returnFromMission5 : returnToMissionMap}
          onReturnToMap={returnFromMission2}
          onSuccess={recordSuccess}
          onResult={recordResult}
          onAttempt={submitAttempt}
          nickname={playerName}
          completedMissionIds={completedMissionIds}
          playerId={playerId}
          sessionToken={sessionToken}
          totalScore={totalScore}
          missionScores={missionScores}
        />
      </>
    )
  }

  if (showTeacher) {
    return <TeacherApp onBack={returnToWelcome} />
  }

  if (showJoinScreen) {
    return (
      <JoinClass
        heading={<GameHeading />}
        skyline={<IntroSkyline />}
        onBack={returnToWelcome}
        restoreError={classRestoreError}
        onRetryRestore={() => {
          const savedClass = loadClassPlayer()
          if (!savedClass) return
          setClassRestoreError('')
          loadPlayerProgress(savedClass.id, savedClass.sessionToken).then((progress) => {
            setClassSession(savedClass)
            setPlayerId(savedClass.id)
            setSessionToken(savedClass.sessionToken)
            setNickname(savedClass.nickname)
            applyProgress(progress.completed_mission_ids, progress.mission_scores, progress.total_score, true)
            setConfirmed(true)
            setShowJoinScreen(false)
            setShowMissionMap(true)
            setShowFinalScreen(allPlayableMissionsComplete(progress.completed_mission_ids))
            setClassSync({ state: 'synced', message: 'Classroom progress is synced.' })
            setProgressError('')
            setProgressReady(true)
            window.location.hash = ''
          }).catch((error) => {
            setClassRestoreError(requestErrorMessage(error, 'Saved class progress could not be loaded. Check the connection, then try again.'))
          })
        }}
        onJoined={(player) => {
          setClassSession(player)
          setPlayerId(player.id)
          setSessionToken(player.sessionToken)
          setNickname(player.nickname)
          applyProgress(player.completedMissionIds, player.missionScores, player.totalScore, true)
          setOfflineMode(false)
          setConfirmed(true)
          setShowJoinScreen(false)
          setShowMissionMap(true)
          setShowFinalScreen(allPlayableMissionsComplete(player.completedMissionIds))
          setClassSync({ state: 'synced', message: 'Classroom progress is synced.' })
          setClassRestoreError('')
          setProgressError('')
          setProgressReady(true)
          window.location.hash = ''
        }}
      />
    )
  }

  if (showMissionMap) {
    return withSafiChat(
      <div className="mission-map-shell">
        {offlineMode && <aside className="backend-offline-banner" role="status">
          <strong>Offline mode</strong>
          <span>Progress is saved only in this browser and will not sync to the server.</span>
        </aside>}
        {classSession && <aside className="class-session-banner" role="status">
          <strong>{classSession.classTitle || 'Class activity'}</strong>
          <span> This class session is separate from solo play. Solo progress stays saved on this browser.</span>
        </aside>}
        {classSession && classSync.state !== 'idle' && <aside className={`class-sync-banner`} data-state={classSync.state} role="status">
          <span>{classSync.message}</span>
          {classSync.state === 'failed' && pendingMissionStart.current && (
            <button className="game-button" type="button" onClick={() => recordMissionStart(pendingMissionStart.current)}>
              Retry sync
            </button>
          )}
        </aside>}
        {progressError && (
          <aside className="backend-offline-banner" role="alert">
            <strong>Saved progress unavailable</strong>
            <span>{progressError}</span>
            <button className="game-button" type="button" onClick={() => refreshSavedProgress()}>Retry</button>
          </aside>
        )}
        <MissionMap
          onBack={() => {
            setShowMissionMap(false)
            if (classSession) {
              setClassSession(null)
              setPlayerId(null)
              setSessionToken(null)
              setNickname('')
              setConfirmed(false)
              setCompletedMissionIds(loadCompletedMissionIds())
              const scores = loadMissionScores()
              setMissionScores(scores)
              setTotalScore(Object.values(scores).reduce((total, score) => total + score, 0))
              setClassSync({ state: 'idle', message: '' })
            }
          }}
          completedMissionIds={progressError ? [] : completedMissionIds}
          onSelectMission={selectMission}
          badgeNotice={badgeNotice}
          progressReady={!progressError && progressReady}
        />
        <dialog ref={infoDialog} className="welcome-info-dialog" aria-labelledby="unavailable-title">
          <h2 id="unavailable-title">Mission unlocked!</h2>
          <p>This challenge isn’t available yet. You can replay any completed mission.</p>
          <form method="dialog">
            <button className="game-button">Got it!</button>
          </form>
        </dialog>
      </div>
    )
  }

  if (showNameScreen) {
    return (
      <main className="name-screen">
        <IntroSkyline />
        <BackButton onBack={returnToWelcome} />
        <GameHeading />

        <form className="name-panel" aria-labelledby="name-title" onSubmit={confirmName}>
          <img
            className="name-safi"
            src={safiName}
            alt=""
            width="1278"
            height="1230"
          />

          <div className="name-details">
            <h2 id="name-title">Choose your <span>player name</span></h2>
            <p>Pick a nickname for your adventure.</p>

            <label htmlFor="nickname">Nickname</label>
            <div className="name-field">
              <span>Cyber</span>
              <input
                id="nickname"
                autoFocus
                autoComplete="off"
                maxLength={20}
                value={nickname}
                onChange={(event) => {
                  setNickname(event.target.value)
                  setConfirmed(false)
                }}
                placeholder="e.g. Luna"
              />
            </div>

            <p className="name-preview" role="status">
              {playerName && (
                <>
                  {confirmed ? 'Name confirmed! ' : 'Your player name: '}
                  <strong>Cyber {playerName}</strong>
                </>
              )}
            </p>
            {startupError && <aside className="backend-startup-error" role="alert">
              {restoreConfirmation ? <>
                <strong>{startupError}</strong>
                <span>
                  {getSavedPlayerNickname()
                    ? `Continue as Cyber ${getSavedPlayerNickname()} to keep that saved progress, or start a new player. Starting a new player creates a fresh server profile and replaces the saved session on this browser only after creation succeeds.`
                    : 'Starting a new player creates a fresh server profile and replaces the saved session on this browser only after creation succeeds. Any progress in the old session will no longer be available here.'}
                </span>
              </> : <span>{startupError}</span>}
            </aside>}
          </div>

          <div className="name-actions" ref={nameActions}>
            <button
              className="game-button name-continue"
              type="submit"
              disabled={!playerName || starting}
            >
              {starting ? 'Starting...' : restoreConfirmation && getSavedPlayerNickname() ? `Continue as Cyber ${getSavedPlayerNickname()}` : startupError ? 'Try again' : 'Continue'}
            </button>
            {startupError && !starting && <div className="startup-recovery-actions">
              {restoreConfirmation && <button className="game-button startup-secondary" type="button" onClick={() => startOnlinePlayer(true)}>Start a new player</button>}
              <button className="game-button startup-secondary" type="button" onClick={continueOffline}>Continue offline</button>
              {restoreConfirmation && <button className="startup-cancel" type="button" onClick={() => { setStartupError(''); setRestoreConfirmation(false) }}>Cancel</button>}
            </div>}
          </div>
        </form>
      </main>
    )
  }

  return (
    <main>
      <section className="welcome-panel" aria-labelledby="game-title">
        <IntroSkyline />
        <div className="welcome-toolbar">
          <a
            className="welcome-teacher"
            href="#/teacher"
            aria-label="Teacher Dashboard"
            onClick={(event) => {
              event.preventDefault()
              window.location.hash = '#/teacher'
              setShowTeacher(true)
            }}
          >
            <svg className="welcome-teacher-icon" aria-hidden="true" viewBox="0 0 24 24">
              <rect x="3" y="3" width="8" height="8" rx="1.6" fill="currentColor" />
              <rect x="13" y="3" width="8" height="5" rx="1.6" fill="currentColor" />
              <rect x="13" y="10" width="8" height="11" rx="1.6" fill="currentColor" />
              <rect x="3" y="13" width="8" height="8" rx="1.6" fill="currentColor" />
            </svg>
            <span className="welcome-teacher-full">Teacher Dashboard</span>
            <span className="welcome-teacher-short" aria-hidden="true">For Teachers</span>
          </a>
          <button
            className="welcome-info"
            type="button"
            aria-label="About Cyber Escape"
            aria-haspopup="dialog"
            onClick={() => infoDialog.current.showModal()}
          >
            i
          </button>
        </div>

        <GameHeading />

        <div className="welcome-stage">
          <div className="welcome-safi">
            <SafiAvatar />
          </div>
        </div>

        <div className="welcome-actions">
          <button
            ref={startButton}
            className="game-button welcome-start"
            type="button"
            onClick={() => setShowNameScreen(true)}
          >
            Start Game
          </button>
          <button
            className="game-button welcome-join"
            type="button"
            onClick={() => {
              window.location.hash = '#/join'
              setShowJoinScreen(true)
            }}
          >
            Join a Class
          </button>
        </div>

        <div className="welcome-partners" aria-label="QueenB and AppsFlyer">
          <img className="welcome-partners-queenb" src={queenBLogo} alt="QueenB" />
          <span className="welcome-partners-x" aria-hidden="true">×</span>
          <img className="welcome-partners-appsflyer" src={appsFlyerLogo} alt="AppsFlyer" />
        </div>

        <dialog
          ref={infoDialog}
          className="welcome-info-dialog welcome-about-dialog"
          aria-labelledby="welcome-info-title"
          onKeyDown={(event) => {
            if (event.key === 'Escape') infoDialog.current?.close()
          }}
        >
          <div className="welcome-about-header">
            <h2 id="welcome-info-title">About Cyber Escape</h2>
            <form method="dialog">
              <button className="welcome-about-close" type="submit" aria-label="Close">
                ×
              </button>
            </form>
          </div>

          <div className="welcome-about-body">
            <section className="welcome-about-row">
              <svg className="welcome-about-icon" aria-hidden="true" viewBox="0 0 24 24">
                <path
                  d="M12 2.4 4.6 5.3v6.2c0 5 3.2 8.5 7.4 10.1 4.2-1.6 7.4-5.1 7.4-10.1V5.3L12 2.4Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M8.4 12.1 10.8 14.5 15.8 9.4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div>
                <h3>The Game</h3>
                <p>Play five missions to practice spotting scams, choosing stronger passwords, and keeping personal information private.</p>
              </div>
            </section>

            <section className="welcome-about-row">
              <img
                className="welcome-about-safi"
                src={safiName}
                alt=""
                width="56"
                height="56"
              />
              <div>
                <h3>Meet Safi</h3>
                <p>Safi is your robot guide. Tap Explain this mission when you’re stuck, and he’ll explain what to do. You can also click Safi to chat with him.</p>
              </div>
            </section>

            <section className="welcome-about-row">
              <svg className="welcome-about-icon" aria-hidden="true" viewBox="0 0 24 24">
                <rect x="3" y="3" width="8" height="8" rx="1.6" fill="currentColor" />
                <rect x="13" y="3" width="8" height="5" rx="1.6" fill="currentColor" />
                <rect x="13" y="10" width="8" height="11" rx="1.6" fill="currentColor" />
                <rect x="3" y="13" width="8" height="8" rx="1.6" fill="currentColor" />
              </svg>
              <div>
                <h3>For Teachers</h3>
                <p>Create a class and share its join code. The Teacher Dashboard shows each student’s progress, how many students started and finished each mission, and how often they asked Safi for a hint. Student conversations stay private.</p>
              </div>
            </section>
          </div>

          <form method="dialog" className="welcome-about-actions">
            <button className="game-button">Got it!</button>
          </form>
        </dialog>
      </section>
    </main>
  )
}
