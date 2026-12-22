import safiIdle from '../assets/mission-map/safi-mission-map.png'
import './SafiGuide.css'

const animatedSrc = `${import.meta.env.BASE_URL}safi-animated.webp`

// Reusable Safi panel. Pages pass their own context and caption.
// This component does not read the player's draft or call the network.
export default function SafiGuide({
  context = {},
  caption = '',
  speaking = false,
  playbackBlocked = false,
  onPlay,
  suggestedReply = '',
  onUseReply,
}) {
  return (
    <aside
      className={`safi-guide ${speaking ? 'speaking' : 'idle'}`}
      data-mission-id={context.missionId || undefined}
      data-round-id={context.roundId || undefined}
      data-scene={context.scene || undefined}
      data-speaking={speaking ? 'true' : 'false'}
    >
      <img
        className="safi-guide-art"
        src={speaking ? animatedSrc : safiIdle}
        alt="Safi, your robot guide"
      />
      <div className="safi-guide-copy">
        {caption && (
          <p className="safi-guide-caption" role="status">{caption}</p>
        )}
        {playbackBlocked && caption && (
          <p className="safi-guide-blocked">Automatic playback was blocked. You can play Safi’s reply.</p>
        )}
        <div className="safi-guide-actions">
          {caption && (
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
