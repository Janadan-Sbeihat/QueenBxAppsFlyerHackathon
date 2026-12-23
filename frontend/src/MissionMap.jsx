import { useEffect, useRef, useState } from 'react'
import safi from './assets/mission-map/safi-mission-map.png'
import SafiChatButton from './safi/SafiChatButton.jsx'
import laptop from './assets/mission-map/laptop.svg'
import password from './assets/mission-map/password.svg'
import phishing from './assets/mission-map/phishing.svg'
import privacy from './assets/mission-map/privacy.svg'
import castle from './assets/mission-map/castle.svg'
import BackButton from './BackButton.jsx'
import MissionCity from './MissionCity.jsx'
import './MissionMap.css'

const missions = [
  { id: 1, title: 'Know Your Space', icon: laptop, x: 25, y: 82, mobileX: 64 },
  { id: 2, title: 'Create Strong Passwords', icon: password, x: 40, y: 66, mobileX: 35 },
  { id: 3, title: 'Spot Online Tricks', icon: phishing, x: 54, y: 51, mobileX: 65 },
  { id: 4, title: 'Protect Your Privacy', icon: privacy, x: 69, y: 36, mobileX: 35 },
  { id: 5, title: 'Be a Cyber Hero!', icon: castle, x: 85, y: 22, mobileX: 63 },
]
const playableMissionIds = [1, 2, 3, 4, 5]

// Safi stands beside the mission to play next. The map remembers his last spot for this
// visit, so after a mission he walks from there to the next one.
const SAFI_SPOT_KEY = 'cyber-escape-map-safi'
const SAFI_WALK_DELAY_MS = 350

function savedSafiSpot() {
  try {
    const saved = Number(window.sessionStorage.getItem(SAFI_SPOT_KEY))
    return missions.some(({ id }) => id === saved) ? saved : null
  } catch {
    return null
  }
}

function saveSafiSpot(id) {
  try {
    window.sessionStorage.setItem(SAFI_SPOT_KEY, String(id))
  } catch {
    // Without storage Safi simply appears at his spot.
  }
}

function useSafiSpot(targetId) {
  const [spot, setSpot] = useState(() => savedSafiSpot() ?? targetId)
  useEffect(() => {
    saveSafiSpot(targetId)
    if (spot === targetId) return undefined
    const timer = window.setTimeout(() => setSpot(targetId), SAFI_WALK_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [spot, targetId])
  return missions.find(({ id }) => id === spot)
}

// On phones the map scrolls. Bring Safi's mission into view if it starts off screen.
function useScrollToMission(mapRef, missionIndex) {
  useEffect(() => {
    const map = mapRef.current
    if (!map || map.scrollHeight <= map.clientHeight + 1 || getComputedStyle(map).overflowY === 'hidden') return
    const target = map.querySelectorAll('.mission-map-button')[missionIndex]
    if (!target) return
    const box = target.getBoundingClientRect()
    const view = map.getBoundingClientRect()
    const header = map.querySelector('.mission-map-header')?.getBoundingClientRect().height || 0
    if (box.top >= view.top + header && box.bottom <= view.bottom) return
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    map.scrollTo({
      top: map.scrollTop + box.top - view.top - (view.height + header - box.height) / 2,
      behavior: smooth ? 'smooth' : 'auto',
    })
  }, [mapRef, missionIndex])
}

// Each segment belongs to its destination. Both routes start at Safi's platform.
const segments = missions.map(({ id, x, y, mobileX }, index) => {
  if (!index) {
    return {
      id,
      desktop: `M10.2 86 C17 86 18 82 ${x} ${y}`,
      mobile: `M18 0 H${mobileX}`,
    }
  }

  const previous = missions[index - 1]
  const start = previous.y
  const left = x - 9.8
  const right = x + 4
  const mobileY = index * 25
  const [from, to] = index % 2 ? [93, 7] : [7, 93]
  return {
    id,
    desktop: `M${previous.x} ${start}
              C${x - 4} ${start} ${right} ${start} ${right} ${start - 2.2}
              C${right} ${start - 5.2} ${left} ${start - 2.6} ${left} ${y + 5}
              Q${left} ${y} ${x} ${y}`,
    mobile: `M${previous.mobileX} ${mobileY - 25}
             Q${from} ${mobileY - 25} ${from} ${mobileY - 20}
             C${from} ${mobileY - 12} ${to} ${mobileY - 17} ${to} ${mobileY - 6}
             Q${to} ${mobileY} ${mobileX} ${mobileY}`,
  }
})

function MissionLock() {
  return (
    <span className="mission-map-lock" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M6 11V8a6 6 0 0 1 12 0v3" fill="none" stroke="currentColor" strokeWidth="3" />
        <rect x="3" y="10" width="18" height="13" rx="3" />
        <path d="M12 15v3" stroke="#172344" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </span>
  )
}

function MapHeader({ onBack, completed, progressReady = true }) {
  return (
    <header className="mission-map-header">
      <BackButton onBack={onBack} />
      <div className="mission-map-heading">
        <h1>
          <svg viewBox="0 0 56 64" aria-hidden="true">
            <defs>
              <linearGradient id="map-crest" x2="0" y2="1">
                <stop stopColor="#1bcbff" /><stop offset="1" stopColor="#0940c8" />
              </linearGradient>
            </defs>
            <path d="M28 3Q43 11 53 11V28Q53 50 28 61Q3 50 3 28V11Q13 11 28 3Z"
              fill="url(#map-crest)" stroke="#5afcff" strokeWidth="4" strokeLinejoin="round" />
            <path d="M28 8V55Q8 45 8 28V15Z" fill="#064296" opacity=".45" />
            <path d="M20 29v-5a8 8 0 0 1 16 0v5" fill="none" stroke="white" strokeWidth="4" />
            <rect x="15" y="26" width="26" height="18" rx="4" fill="white" />
            <path d="M28 33v5" stroke="#0751c8" strokeWidth="4" strokeLinecap="round" />
          </svg>
          <span>Mission <em>Map</em></span>
        </h1>
        <p>Complete the missions to become a Cyber Hero!</p>
      </div>
      <div className="mission-map-progress">
        <svg viewBox="0 0 42 42" aria-hidden="true">
          <defs>
            <linearGradient id="map-star" x2=".2" y2="1">
              <stop stopColor="#fff78a" /><stop offset=".5" stopColor="#ffd633" /><stop offset="1" stopColor="#ff8a00" />
            </linearGradient>
          </defs>
          <path d="M21 3l6 12 13 2-10 9 2 13-11-6-11 6 2-13-10-9 13-2z"
            fill="url(#map-star)" stroke="#fff097" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        <strong>{progressReady ? `${completed} / ${missions.length}` : '…'}</strong>
        <progress aria-label="Missions completed" value={progressReady ? completed : 0} max={missions.length} />
      </div>
    </header>
  )
}

export default function MissionMap({
  onBack,
  onSelectMission,
  completedMissionIds = [],
  badgeNotice = null,
  progressReady = true,
}) {
  const completed = new Set(completedMissionIds)
  const nextMission = missions.find(({ id }) => playableMissionIds.includes(id) && !completed.has(id))
  const completedAvailable = missions.filter(({ id }) => playableMissionIds.includes(id) && completed.has(id)).length
  // Once every mission is done, Safi waits by the castle.
  const safiTarget = nextMission || missions[missions.length - 1]
  const safiSpot = useSafiSpot(safiTarget.id)
  const safiIndex = missions.indexOf(safiSpot)
  const mapRef = useRef(null)
  useScrollToMission(mapRef, missions.indexOf(safiTarget))

  return (
    <main ref={mapRef} className="mission-map">
      <MissionCity />
      <MapHeader onBack={onBack} completed={completedAvailable} progressReady={progressReady} />
      {progressReady && completedAvailable === 0 && (
        <p className="mission-map-empty" role="status">No saved mission progress yet. Start Mission 1 when you are ready.</p>
      )}
      {badgeNotice}
      <div className="mission-map-route">
        <svg className="mission-map-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {segments.map(({ id, desktop, mobile }) => (
            <g key={id} className={completed.has(id) ? 'mission-map-lit' : undefined}>
              <path className="desktop-route" d={desktop} />
              <path className="mobile-route" d={mobile} />
            </g>
          ))}
        </svg>
        <span className="mission-map-start" aria-hidden="true">
          <span className="mission-map-platform" />
        </span>
        <div
          className="mission-map-safi"
          style={{
            '--x': `${safiSpot.x}%`, '--y': `${safiSpot.y}%`,
            '--mobile-x': `${safiSpot.mobileX}%`, '--mobile-y': `${safiIndex * 25}%`,
            // On phones Safi stands on the side of the mission with more room.
            '--mobile-side': safiSpot.mobileX < 50 ? 1 : -1,
          }}
        >
          <SafiChatButton className="mission-map-safi-button">
            <img src={safi} alt="" />
          </SafiChatButton>
        </div>
        <ol className="mission-map-list">
          {missions.map(({ id, title, icon, x, y, mobileX }, index) => {
            const done = progressReady && completed.has(id)
            const current = progressReady && id === nextMission?.id
            const locked = !progressReady || (!done && !current)
            return (
              <li key={id} style={{
                '--x': `${x}%`, '--y': `${y}%`,
                '--mobile-x': `${mobileX}%`, '--mobile-y': `${index * 25}%`,
              }}>
                <button
                  className="mission-map-button"
                  type="button"
                  disabled={locked}
                  data-completed={done}
                  aria-current={current ? 'step' : undefined}
                  aria-label={`${id}. ${title}${locked ? ', locked' : done ? ', completed' : ''}`}
                  onClick={() => onSelectMission?.(id)}
                >
                  <span className="mission-map-platform" aria-hidden="true" />
                  <img className="mission-map-icon" src={icon} alt="" />
                  <span className="mission-map-plate">
                    <span className="mission-map-number">{id}</span>
                    <span className="mission-map-title">{title}</span>
                    {locked && <MissionLock />}
                    {done && <span className="mission-map-check" aria-hidden="true">✓</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </main>
  )
}
