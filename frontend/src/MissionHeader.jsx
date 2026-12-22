import { createPortal } from 'react-dom'
import BackButton from './BackButton.jsx'
import { playableMissionIds } from './missionRules.js'
import './MissionHeader.css'

export default function MissionHeader({
  missionId,
  completedMissionIds = [],
  onBack,
  icon = null,
  title,
  titleId,
  description = '',
  challengeLabel = '',
}) {
  const completed = new Set(completedMissionIds)

  return (
    <header className="mission-header">
      {createPortal(<BackButton onBack={onBack} />, document.body)}
      <div
        className="mission-progress"
        aria-label={`Mission ${missionId} of ${playableMissionIds.length}`}
      >
        {playableMissionIds.map((id) => {
          const done = completed.has(id)
          const current = id === missionId
          return (
            <i
              key={id}
              className={`${done ? 'done' : ''} ${current ? 'current' : ''}`.trim()}
              aria-current={current ? 'step' : undefined}
            />
          )
        })}
      </div>
      {challengeLabel ? <p className="mission-challenge-label">{challengeLabel}</p> : null}
      <div className="mission-title-row">
        {icon}
        <h1 id={titleId}>{title}</h1>
      </div>
      {description ? <div className="mission-header-copy">{description}</div> : null}
    </header>
  )
}
