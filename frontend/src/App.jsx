import { useRef, useState } from 'react'
import BackButton from './BackButton.jsx'
import './App.css'
import SafiAvatar from './SafiAvatar.jsx'
import safiName from './assets/safi-name.png'
import MissionMap from './MissionMap.jsx'
import MissionCity from './MissionCity.jsx'
import Mission1 from './Mission1.jsx'
import Mission2 from './Mission2.jsx'
import Mission3 from './Mission3.jsx'
import Mission5 from './Mission5.jsx'
import {
  hasShownBadgeNotice,
  loadCompletedMissionIds,
  markBadgeNoticeShown,
  recordMissionAttempt,
  saveCompletedMissionIds,
  startPlayer,
} from './missionProgress.js'

const missionScreens = { 1: Mission1, 2: Mission2, 3: Mission3, 5: Mission5 }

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
  const [showMissionMap, setShowMissionMap] = useState(false)
  const [nickname, setNickname] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [activeMission, setActiveMission] = useState(0)
  const [completedMissionIds, setCompletedMissionIds] = useState(loadCompletedMissionIds)
  const [playerId, setPlayerId] = useState(null)
  const [starting, setStarting] = useState(false)
  const [showBadgeNotice, setShowBadgeNotice] = useState(false)
  const mission2FirstClear = useRef(false)

  function exitMission5TestMode() {
    const url = new URL(window.location.href)
    url.searchParams.delete('mission5Test')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    setMission5TestMode(false)
  }

  const startButton = useRef(null)
  const infoDialog = useRef(null)
  const playerName = nickname.trim()

  function returnToWelcome() {
    setConfirmed(false)
    setShowNameScreen(false)
    requestAnimationFrame(() => startButton.current?.focus())
  }

  async function confirmName(event) {
    event.preventDefault()

    if (!playerName || starting) return

    setStarting(true)
    try {
      const player = await startPlayer(playerName)
      setPlayerId(player.id)
      setCompletedMissionIds(player.completedMissionIds)
      saveCompletedMissionIds(player.completedMissionIds)
    } catch (error) {
      // Keep playing offline with the progress saved in this browser.
      console.warn('Backend unavailable, progress stays in this browser only.', error)
      setPlayerId(null)
    } finally {
      setStarting(false)
    }

    setConfirmed(true)
    setShowMissionMap(true)
  }

  function returnToMissionMap() {
    mission2FirstClear.current = false
    setActiveMission(0)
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
  }

  function recordResult(correct) {
    if (playerId) {
      recordMissionAttempt(playerId, activeMission, correct).catch((error) => {
        console.warn('Could not save the mission result.', error)
      })
    }

    if (!correct || completedMissionIds.includes(activeMission)) return

    const updated = [...completedMissionIds, activeMission]
    setCompletedMissionIds(updated)
    saveCompletedMissionIds(updated)

    if (activeMission === 2) mission2FirstClear.current = true
  }

  function recordSuccess() {
    recordResult(true)
  }

  function selectMission(id) {
    if (missionScreens[id]) setActiveMission(id)
    else infoDialog.current.showModal()
  }

  if (mission5TestMode) {
    return <Mission5
      testMode
      onBack={exitMission5TestMode}
      onSuccess={() => {}}
      completedMissionIds={[1, 2, 3, 4]}
    />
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

  const ActiveMission = missionScreens[activeMission]
  if (ActiveMission) {
    return (
      <ActiveMission
        onBack={activeMission === 2 ? returnFromMission2 : returnToMissionMap}
        onReturnToMap={returnFromMission2}
        onSuccess={recordSuccess}
        onResult={recordResult}
        nickname={playerName}
        completedMissionIds={completedMissionIds}
      />
    )
  }

  if (showMissionMap) {
    return (
      <div className="mission-map-shell">
        <MissionMap
          onBack={() => setShowMissionMap(false)}
          completedMissionIds={completedMissionIds}
          onSelectMission={selectMission}
          badgeNotice={badgeNotice}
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
          </div>

          <div className="name-actions">
            <button
              className="game-button name-continue"
              type="submit"
              disabled={!playerName || starting}
            >
              Continue
            </button>
          </div>
        </form>
      </main>
    )
  }

  return (
    <main>
      <section className="welcome-panel" aria-labelledby="game-title">
        <IntroSkyline />
        <button
          className="welcome-info"
          type="button"
          aria-label="About Cyber Escape"
          aria-haspopup="dialog"
          onClick={() => infoDialog.current.showModal()}
        >
          i
        </button>

        <GameHeading />

        <div className="welcome-stage">
          <SafiAvatar />
        </div>

        <div className="welcome-actions">
          <button
            ref={startButton}
            className="game-button"
            type="button"
            onClick={() => setShowNameScreen(true)}
          >
            Start Game
          </button>
        </div>

        <dialog
          ref={infoDialog}
          className="welcome-info-dialog"
          aria-labelledby="welcome-info-title"
        >
          <h2 id="welcome-info-title">About Cyber Escape</h2>
          <p>Solve puzzles and learn how to stay safe online.</p>

          <h3>Meet Safi</h3>
          <p>
            I’m Safi, your robot guide! I’ll be with you on every mission
            and help you make safe choices online.
          </p>

          <form method="dialog">
            <button className="game-button">Got it!</button>
          </form>
        </dialog>
      </section>
    </main>
  )
}
