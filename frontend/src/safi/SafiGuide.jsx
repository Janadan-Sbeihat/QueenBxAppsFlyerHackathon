import safiIdle from '../assets/mission-map/safi-mission-map.png'
import SafiChatButton from './SafiChatButton.jsx'
import './SafiGuide.css'

const animatedSrc = `${import.meta.env.BASE_URL}safi-animated.webp`

// Reusable Safi panel. Pages pass their own context and caption, and an optional
// action (the "Explain this mission" button) shown at the top.
// This component does not read the player's draft or call the network.
export default function SafiGuide({
  context = {},
  caption = '',
  availability = '',
  speaking = false,
  playbackBlocked = false,
  onPlay,
  suggestedReply = '',
  onUseReply,
  action = null,
}) {
  const spoken = Boolean(caption)
  return (
    <aside
      className={`safi-guide ${speaking ? 'speaking' : 'idle'}`}
      data-mission-id={context.missionId || undefined}
      data-round-id={context.roundId || undefined}
      data-scene={context.scene || undefined}
      data-speaking={speaking ? 'true' : 'false'}
    >
      {action && <div className="safi-guide-action">{action}</div>}
      {/* Pages size Safi through .safi-guide-picture, with or without the chat button. */}
      <div className="safi-guide-picture">
        <SafiChatButton>
          <img
            className="safi-guide-art"
            src={speaking ? animatedSrc : safiIdle}
            alt="Safi, your robot guide"
          />
        </SafiChatButton>
      </div>
      <div className="safi-guide-copy">
        {spoken && (
          <p className="safi-guide-caption" role="status">{caption}</p>
        )}
        {!spoken && availability && (
          <p className="safi-guide-caption" role="status">{availability}</p>
        )}
        {playbackBlocked && spoken && (
          <p className="safi-guide-blocked">Automatic playback was blocked. You can play Safi’s reply.</p>
        )}
        <div className="safi-guide-actions">
          {spoken && (
            <button className="safi-guide-play" type="button" onClick={onPlay}>
              Play Safi’s reply
            </button>
          )}
          {suggestedReply && onUseReply && (
            <button className="safi-guide-use" type="button" onClick={() => onUseReply(suggestedReply)}>
              Use this reply
            </button>
          )}
        </div>
      </div>
    </aside>
  )
}
