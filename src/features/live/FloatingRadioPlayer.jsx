import { useState } from "react";
import { Link } from "react-router-dom";
import StatusBadge from "../../components/ui/StatusBadge";
import { siteConfig } from "../../config/site";
import { useRadioPlayer } from "./useRadioPlayer";

function FloatingRadioPlayer() {
  const [controlsExpanded, setControlsExpanded] = useState(false);
  const {
    hasPlayableMedia,
    isConnecting,
    isMediaPlaying,
    isMuted,
    mediaType,
    nowPlaying,
    setVolume,
    status: currentStatus,
    toggleMute,
    toggleMediaPlayback,
    volume,
  } = useRadioPlayer();
  const mediaLabel =
    mediaType === "podcast" ? "episode" : mediaType === "mix" ? "mix" : "radio";
  const stationLabel =
    mediaType === "podcast"
      ? "PODCAST EPISODE"
      : mediaType === "mix"
        ? "DJ MIX"
        : siteConfig.brand.stationName;

  const displayTitle = nowPlaying?.title
    || (nowPlaying?.mode === "live" ? "Live broadcast" : null)
    || "Track title unavailable";
  const displayArtist = nowPlaying?.mode === "recorded"
    ? (nowPlaying.presenter ? `Recorded show · ${nowPlaying.presenter}` : "Recorded show")
    : nowPlaying?.mode === "live"
      ? (nowPlaying.artist || "Live show")
      : nowPlaying?.artist || "Artist metadata unavailable";

  function handleVolumeChange(event) {
    setVolume(Number(event.currentTarget.value));
  }

  return (
    <aside
      aria-label="BlacqVibes Radio player"
      className={`radio-player${controlsExpanded ? " is-expanded" : ""}`}
    >
      <div aria-hidden="true" className="radio-player__artwork">
        <span />
        <span />
        <span />
        <span />
      </div>

      <div className="radio-player__track">
        <span className="radio-player__station">
          {stationLabel}
        </span>
        <span className="radio-player__title">
          {displayTitle}
        </span>
        <span className="radio-player__artist">
          {displayArtist}
        </span>
      </div>

      <StatusBadge
        className="radio-player__status"
        status={currentStatus.badge}
      >
        {currentStatus.label}
      </StatusBadge>

      <label className="radio-player__volume">
        <span>VOLUME</span>
        <input
          aria-label="Radio player volume"
          disabled={!hasPlayableMedia}
          max="1"
          min="0"
          onChange={handleVolumeChange}
          step="0.01"
          type="range"
          value={volume}
        />
      </label>

      <button
        aria-label={
          isMuted
            ? `Unmute ${mediaLabel}`
            : isMediaPlaying
              ? `Mute ${mediaLabel}`
              : `Play ${mediaLabel}`
        }
        className="radio-player__play"
        disabled={!hasPlayableMedia || isConnecting}
        onClick={isMediaPlaying ? toggleMute : toggleMediaPlayback}
        title={
          hasPlayableMedia
            ? isMuted
              ? `Unmute ${mediaLabel}`
              : isMediaPlaying
                ? `Mute ${mediaLabel}`
                : `Play ${mediaLabel}`
            : "No audio source is available"
        }
        type="button"
      >
        <span aria-hidden="true">{isMuted ? "🔇" : isMediaPlaying ? "🔊" : "▶"}</span>
        <span className="radio-player__play-label">
          {isMuted ? "UNMUTE" : isMediaPlaying ? "MUTE" : "PLAY"}
        </span>
      </button>

      <button
        aria-controls="radio-player-secondary"
        aria-expanded={controlsExpanded}
        aria-label={controlsExpanded ? "Hide player controls" : "More player controls"}
        className="radio-player__expand"
        onClick={() => setControlsExpanded((expanded) => !expanded)}
        type="button"
      >
        <span aria-hidden="true">{controlsExpanded ? "−" : "+"}</span>
      </button>

      <div className="radio-player__secondary" id="radio-player-secondary">
        <label className="radio-player__volume radio-player__volume--mobile">
          <span>VOLUME</span>
          <input
            aria-label="Radio player volume"
            disabled={!hasPlayableMedia}
            max="1"
            min="0"
            onChange={handleVolumeChange}
            step="0.01"
            type="range"
            value={volume}
          />
        </label>
        <Link className="radio-player__live-link" to="/live">
          OPEN LIVE RADIO <span aria-hidden="true">↗</span>
        </Link>
      </div>

      <Link className="radio-player__live-link radio-player__live-link--desktop" to="/live">
        LIVE RADIO <span aria-hidden="true">↗</span>
      </Link>
    </aside>
  );
}

export default FloatingRadioPlayer;
