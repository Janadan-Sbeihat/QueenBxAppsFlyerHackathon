import { useRef } from 'react'
import SafiGuide from './SafiGuide.jsx'
import { useSafiCoach } from './useSafiCoach.js'
import { newAttemptRequestId, recordSafiHintRequest } from '../missionProgress.js'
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
  const hintRequestId = useRef(null)

  async function askForHint() {
    if (playerId && sessionToken) {
      if (!hintRequestId.current) hintRequestId.current = newAttemptRequestId()
      try {
        await recordSafiHintRequest(playerId, sessionToken, missionId, hintRequestId.current)
        hintRequestId.current = null
      } catch {
        // A deliberate request still counts after retry with the same id.
      }
    }
    if (onAsk) onAsk(safi)
    else safi.ask('hint_requested')
  }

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
        onClick={askForHint}
      >
        {safi.waiting ? 'Safi is thinking…' : hintLabel}
      </button>
    </div>
  )
}
