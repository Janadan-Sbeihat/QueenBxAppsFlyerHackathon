const STATUS_COLORS = {
  not_started: '#8aa0d8',
  in_progress: '#f0b429',
  completed: '#3ecf8e',
}

export function StatusDonut({ status }) {
  const total = status?.denominator || 0
  const slices = [
    { key: 'not_started', label: 'Not started', value: status?.not_started || 0 },
    { key: 'in_progress', label: 'In progress', value: status?.in_progress || 0 },
    { key: 'completed', label: 'Completed all five missions', value: status?.completed || 0 },
  ]
  if (!total) {
    return (
      <div className="teacher-empty" role="status">
        <p>No students have joined yet.</p>
        <p>Share the class code so students can join. Their progress will appear here.</p>
      </div>
    )
  }

  const radius = 54
  const circumference = 2 * Math.PI * radius
  let offset = 0
  return (
    <div className="teacher-donut-wrap">
      <svg className="teacher-donut" viewBox="0 0 140 140" role="img" aria-labelledby="status-donut-title status-donut-desc">
        <title id="status-donut-title">Class status</title>
        <desc id="status-donut-desc">
          {slices.map((slice) => `${slice.label}: ${slice.value} of ${total}`).join('. ')}
        </desc>
        <circle cx="70" cy="70" r={radius} fill="none" stroke="#243066" strokeWidth="18" />
        {slices.map((slice) => {
          const length = (slice.value / total) * circumference
          const circle = (
            <circle
              key={slice.key}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={STATUS_COLORS[slice.key]}
              strokeWidth="18"
              strokeDasharray={`${length} ${circumference - length}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 70 70)"
            />
          )
          offset += length
          return circle
        })}
        <text x="70" y="66" textAnchor="middle" className="teacher-donut-total">{total}</text>
        <text x="70" y="84" textAnchor="middle" className="teacher-donut-caption">joined</text>
      </svg>
      <ul className="teacher-legend">
        {slices.map((slice) => (
          <li key={slice.key}>
            <span className="teacher-swatch" style={{ background: STATUS_COLORS[slice.key] }} aria-hidden="true" />
            <span>{slice.label}</span>
            <strong>{slice.value} of {total}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function MissionBars({ missions, joined }) {
  const max = Math.max(joined || 0, 1)
  return (
    <div className="teacher-bars">
      <p className="teacher-chart-summary">
        Counts are unique students. Percentages use joined students ({joined}) unless a row says otherwise.
      </p>
      {missions.map((mission) => (
        <article key={mission.mission_id} className="teacher-bar-card">
          <h3>Mission {mission.mission_id}: {mission.title}</h3>
          <BarRow label="Started" value={mission.started} max={max} suffix={`of ${joined} joined`} />
          <BarRow label="Completed" value={mission.completed} max={max} suffix={`of ${joined} joined`} />
          <BarRow
            label="Started, not completed"
            value={mission.started_not_completed}
            max={Math.max(mission.started, 1)}
            suffix={mission.started ? `of ${mission.started} starters` : 'no starters yet'}
          />
          <p className="teacher-hint-count">
            Explicit Safi hint requests: <strong>{mission.hint_count}</strong>
          </p>
        </article>
      ))}
    </div>
  )
}

function BarRow({ label, value, max, suffix }) {
  const width = `${Math.round((value / max) * 100)}%`
  return (
    <div className="teacher-bar-row">
      <div className="teacher-bar-label">
        <span>{label}</span>
        <strong>{value} {suffix}</strong>
      </div>
      <div className="teacher-bar-track" aria-hidden="true">
        <div className="teacher-bar-fill" style={{ width }} />
      </div>
    </div>
  )
}
