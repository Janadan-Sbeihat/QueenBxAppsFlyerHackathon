import SafiGuide from './SafiGuide.jsx'
import { useSafiCoach } from './useSafiCoach.js'
import './SafiCoach.css'

export default function SafiCoach({
  playerId,
  sessionToken,
  missionId,
  challengeId,
  scene,
  hintLabel = 'Safi Hint',
  onAsk,
  coach,
}) {
  const local = useSafiCoach({ playerId, sessionToken, missionId, challengeId })
  const safi = coach || local

  return (
    <div className="safi-coach">
      <SafiGuide
        context={{ missionId, scene, roundId: challengeId }}
        caption={safi.caption}
        availability={safi.availability}
        speaking={safi.speaking}
        playbackBlocked={safi.playbackBlocked}
        onPlay={safi.play}
      />
      <button
        className="safi-coach-hint"
        type="button"
        disabled={safi.waiting}
        onClick={() => (onAsk ? onAsk(safi) : safi.ask('hint_requested'))}
      >
        {safi.waiting ? 'Safi is thinking…' : hintLabel}
      </button>
    </div>
  )
}
