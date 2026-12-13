import { useState } from "react";
import { Link } from "react-router-dom";
import Container from "../../components/ui/Container";
import StatusBadge from "../../components/ui/StatusBadge";
import { useSiteSettings } from "../../data/siteSettingsContext.js";
import { useRadioPlayer } from "./useRadioPlayer";
import RadioVisualizer from "./RadioVisualizer";
import "./live-radio-page.css";

const relatedPages = [
  { label: "SHOWS", description: "Meet the shows and presenters.", to: "/shows" },
  {
    label: "PODCASTS",
    description: "Catch episodes on demand.",
    to: "/podcasts",
  },
  { label: "MIXES", description: "Explore DJ mixes.", to: "/mixes" },
];

function formatPlayedAt(playedAt) {
  if (!playedAt) return null;
  return new Date(playedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function LiveRadioPage() {
  const { brand, station } = useSiteSettings();
  const {
    hasStream,
    hasPlayableMedia,
    isConnecting,
    isPlaying,
    nowPlaying,
    radioMetadata,
    setVolume,
    status,
    togglePlayback,
    volume,
  } = useRadioPlayer();
  const [failedArtworkUrl, setFailedArtworkUrl] = useState(null);
  const showArtwork = Boolean(nowPlaying?.artworkUrl) && failedArtworkUrl !== nowPlaying?.artworkUrl;

  const broadcastMode = nowPlaying?.mode || "music";
  const isProgramme = broadcastMode === "live" || broadcastMode === "recorded";
  const trackLabel = broadcastMode === "live"
    ? "LIVE SHOW"
    : broadcastMode === "recorded"
      ? "RECORDED SHOW"
      : "NOW PLAYING";
  const heading = nowPlaying?.title
    || (broadcastMode === "live" ? (nowPlaying?.presenter || "Live broadcast") : null)
    || "Track information unavailable";
  const presenterLine = isProgramme && nowPlaying?.presenter
    ? `with ${nowPlaying.presenter}`
    : null;
  const songLine = isProgramme && nowPlaying?.songTitle
    ? [nowPlaying.songArtist, nowPlaying.songTitle].filter(Boolean).join(" — ")
    : null;

  const trackMeta = [
    !isProgramme && radioMetadata?.presenter ? `Presented by ${radioMetadata.presenter}` : null,
  ].filter(Boolean);

  return (
    <div className="live-radio-page">
      <section aria-labelledby="live-radio-title" className="live-radio">
        <Container className="live-radio__inner">
          <div className="live-radio__intro">
            <p className="live-radio__eyebrow">
              ONLINE RADIO <span aria-hidden="true">/</span>{" "}
              {brand.location}
            </p>
            <h1 className="live-radio__title" id="live-radio-title">
              {brand.name} <span>LIVE.</span>
            </h1>
            <p className="live-radio__description">
              {station.description}{" "}
              {station.streamAvailability}
            </p>
          </div>

          <RadioVisualizer
            artworkUrl={nowPlaying?.artworkUrl || null}
            badgeLabel={
              broadcastMode === "live"
                ? "LIVE ON AIR"
                : broadcastMode === "recorded"
                  ? "PRE-RECORDED"
                  : isPlaying
                    ? "LIVE NOW"
                    : null
            }
            badgeStatus={broadcastMode === "recorded" ? "ready" : "live"}
            subtitle={presenterLine || nowPlaying?.artist || null}
            title={heading}
          />

          <section
            aria-label="Live radio player"
            className="live-radio__console"
          >
            <div className="live-radio__console-heading">
              <span className="live-radio__station">
                {brand.stationName}
              </span>
              <StatusBadge status={status.badge}>{status.label}</StatusBadge>
            </div>

            <div className="live-radio__now-playing">
              <div className="live-radio__artwork">
                {showArtwork ? (
                  <img
                    alt={`${nowPlaying.title || "Track"} artwork`}
                    onError={() => setFailedArtworkUrl(nowPlaying.artworkUrl)}
                    src={nowPlaying.artworkUrl}
                  />
                ) : (
                  <div
                    aria-label="Track artwork unavailable"
                    className="live-radio__artwork-placeholder"
                    role="img"
                  >
                    <span aria-hidden="true">BV</span>
                    <small>ARTWORK UNAVAILABLE</small>
                  </div>
                )}
              </div>

              <div className="live-radio__track">
                <span className="live-radio__track-label">{trackLabel}</span>
                <h2>{heading}</h2>
                {isProgramme ? (
                  presenterLine && <p>{presenterLine}</p>
                ) : (
                  <p>{nowPlaying?.artist || "Artist information unavailable"}</p>
                )}
                {isProgramme && nowPlaying?.programmeDescription && (
                  <p className="live-radio__programme-description">
                    {nowPlaying.programmeDescription}
                  </p>
                )}
                {songLine && (
                  <p className="live-radio__song-line">
                    {broadcastMode === "live" ? "Live track" : "Recorded track"}: {songLine}
                  </p>
                )}
                {trackMeta.length > 0 && (
                  <p className="live-radio__track-meta">{trackMeta.join(" · ")}</p>
                )}
                {broadcastMode === "live" ? (
                  <StatusBadge className="live-radio__on-air" status="live">
                    LIVE ON AIR
                  </StatusBadge>
                ) : broadcastMode === "recorded" ? (
                  <StatusBadge className="live-radio__on-air" status="ready">
                    PRE-RECORDED
                  </StatusBadge>
                ) : isPlaying && (
                  <StatusBadge className="live-radio__on-air" status="live">
                    LIVE NOW
                  </StatusBadge>
                )}
              </div>
            </div>

            {radioMetadata?.history?.length > 0 && (
              <section aria-label="Recently played" className="live-radio__history">
                <span className="live-radio__track-label">RECENTLY PLAYED</span>
                <ol>
                  {radioMetadata.history.map((item, index) => {
                    const label = [item.artist, item.title].filter(Boolean).join(" — ") || "Unknown track";
                    return (
                      <li key={`${item.playedAt || index}-${item.title || item.artist || index}`}>
                        <span>{label}</span>
                        {item.playedAt && (
                          <time dateTime={new Date(item.playedAt).toISOString()}>
                            {formatPlayedAt(item.playedAt)}
                          </time>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}

            <div className="live-radio__controls">
              <button
                aria-label={isPlaying ? "Pause radio" : "Play radio"}
                className="live-radio__play"
                disabled={!hasStream || isConnecting}
                onClick={togglePlayback}
                title={!hasStream ? "Radio stream is not configured" : undefined}
                type="button"
              >
                <span aria-hidden="true">{isPlaying ? "Ⅱ" : "▶"}</span>
                <span>{isPlaying ? "PAUSE RADIO" : "PLAY RADIO"}</span>
              </button>

              <label className="live-radio__volume">
                <span>VOLUME</span>
                <input
                  aria-label="Radio volume"
                  disabled={!hasPlayableMedia}
                  max="1"
                  min="0"
                  onChange={(event) =>
                    setVolume(Number(event.currentTarget.value))
                  }
                  step="0.01"
                  type="range"
                  value={volume}
                />
              </label>
            </div>
          </section>
        </Container>
      </section>

      <section
        aria-labelledby="live-radio-about"
        className="live-radio__more"
      >
        <Container className="live-radio__more-inner">
          <div className="live-radio__about">
            <span className="live-radio__eyebrow">YOUR STATION</span>
            <h2 id="live-radio-about">{station.aboutTitle}</h2>
            <p>{station.description}</p>
          </div>

          <nav aria-label="Explore BlacqVibes Radio" className="live-radio__links">
            {relatedPages.map(({ description, label, to }) => (
              <Link className="live-radio__link" key={to} to={to}>
                <span>
                  <strong>{label}</strong>
                  <small>{description}</small>
                </span>
                <span aria-hidden="true">↗</span>
              </Link>
            ))}
          </nav>
        </Container>
      </section>
    </div>
  );
}

export default LiveRadioPage;
