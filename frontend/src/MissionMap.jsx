import './MissionMap.css'

const missions = [
  ['Digital', 'Footprint'],
  ['Password', 'Power'],
  ['Phishing', 'Alert'],
  ['Privacy', 'Control'],
  ['Shield', 'Your Account'],
]

function MissionBadge({ locked, number }) {
  if (locked) {
    return (
      <span className="mission-map-medal mission-map-lock" aria-hidden="true">
        <svg viewBox="0 0 48 48" fill="currentColor">
          <path d="M13 22v-7a11 11 0 0 1 22 0v7" fill="none" stroke="currentColor" strokeWidth="5" />
          <rect x="6" y="18" width="36" height="27" rx="6" />
          <path d="M22 32a4 4 0 1 1 4 0l1 6h-6z" fill="#1b4693" />
        </svg>
      </span>
    )
  }

  return (
    <svg className="mission-map-medal mission-map-shield" aria-hidden="true" viewBox="0 0 100 110">
      <defs>
        <linearGradient id={`map-gold-${number}`} x2="0" y2="1">
          <stop stopColor="#fffab4" />
          <stop offset=".4" stopColor="#ffb325" />
          <stop offset=".7" stopColor="#fff07a" />
          <stop offset="1" stopColor="#ff961b" />
        </linearGradient>
        <linearGradient id={`map-purple-${number}`} x2=".35" y2="1">
          <stop stopColor="#ce65ff" />
          <stop offset=".45" stopColor="#8023dc" />
          <stop offset="1" stopColor="#351088" />
        </linearGradient>
      </defs>
      <path
        d="M50 5Q70 17 94 19V46Q94 85 50 105Q6 85 6 46V19Q30 17 50 5Z"
        fill={`url(#map-purple-${number})`}
        stroke={`url(#map-gold-${number})`}
        strokeWidth="8"
        strokeLinejoin="round"
      />
      <path
        d="M50 15Q66 24 85 27V46Q85 79 50 95Q15 79 15 46V27Q34 24 50 15Z"
        fill="none" stroke="#f7acff" strokeOpacity=".55" strokeWidth="2"
      />
      <path
        d="m30 53 14 14 27-30"
        fill="none" stroke="#54ffff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round"
      />
    </svg>
  )
}

export default function MissionMap({
  onBack,
  onSelectMission,
  unlockedMission = 1,
}) {
  return (
    <main className="mission-map">
      <div className="mission-map-content">
        <header className="mission-map-header">
          <button
            className="mission-map-back"
            type="button"
            aria-label="Back to player name"
            onClick={onBack}
          >
            <svg
              viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
            >
              <path d="M20 12H4m7-7-7 7 7 7" />
            </svg>
          </button>

          <h1>Mission Map</h1>
        </header>

        <div className="mission-map-route">
          <svg className="mission-map-path" viewBox="0 0 200 400" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M100 0 C0 38 0 62 100 100 C135 165 50 135 50 200 S150 235 150 300 S50 335 50 400"
              fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke"
            />
          </svg>
          <ol className="mission-map-list">
            {missions.map(([first, second], index) => {
              const title = `${first} ${second}`
              const number = index + 1
              const locked = number > unlockedMission

              return (
                <li key={title} className="mission-map-row">
                  <button
                    className={`mission-map-button${locked ? '' : ' mission-map-button--open'}`}
                    type="button"
                    disabled={locked}
                    aria-label={`${number}. ${title}${locked ? ', locked' : ''}`}
                    onClick={() => onSelectMission?.(number)}
                  >
                    <MissionBadge locked={locked} number={number} />
                    <span>{number}. {first}<br />{second}</span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </main>
  )
}
