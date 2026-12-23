import { useEffect } from 'react'
import safiAvatar from './assets/mission-map/safi-mission-map.png'
import SafiChatButton from './safi/SafiChatButton.jsx'
import './MissionCompleteDialog.css'

export function starsForMissionScore(missionId, score) {
  if (missionId === 2) return score >= 270 ? 3 : score >= 195 ? 2 : 1
  if (missionId === 3 || missionId === 4) return score >= 200 ? 3 : score >= 170 ? 2 : 1
  return score >= 100 ? 3 : score >= 85 ? 2 : 1
}

export default function MissionCompleteDialog({
  dialogRef,
  open,
  missionName,
  score,
  stars,
  continueLabel = 'CONTINUE',
  onContinue,
  children,
}) {
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open, dialogRef])

  return (
    <dialog
      ref={dialogRef}
      className="welcome-info-dialog mission-completion-dialog"
      aria-labelledby="mission-complete-title"
      onCancel={(event) => event.preventDefault()}
    >
      <SafiChatButton>
        <img className="mission-completion-safi" src={safiAvatar} alt="Safi, your robot guide" />
      </SafiChatButton>
      <h2 id="mission-complete-title">Mission Complete!</h2>
      {missionName ? <p className="mission-completion-name">{missionName}</p> : null}
      <p className="mission-completion-score">
        {score} points
        {stars ? <span aria-label={`${stars} stars earned`}>{'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</span> : null}
      </p>
      {children}
      <button className="game-button mission-completion-continue" type="button" onClick={onContinue} autoFocus>
        {continueLabel}
      </button>
    </dialog>
  )
}
