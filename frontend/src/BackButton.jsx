import './BackButton.css'

export default function BackButton({ onBack }) {
  return (
    <button className="back-button" type="button" aria-label="Back" onClick={onBack}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <path d="M17 2 7 12l10 10" fill="none" stroke="currentColor" strokeWidth="3" />
      </svg>
    </button>
  )
}
