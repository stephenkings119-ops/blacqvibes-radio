import { Link } from "react-router-dom";
import Container from "../../components/ui/Container";
import StatusBadge from "../../components/ui/StatusBadge";
import { useSiteSettings } from "../../data/siteSettingsContext.js";
import { useRadioPlayer } from "./useRadioPlayer";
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

function LiveRadioPage() {
  const { brand, station } = useSiteSettings();
  const {
    hasStream,
    hasPlayableMedia,
    isConnecting,
    isPlaying,
    nowPlaying,
    setVolume,
    status,
    togglePlayback,
    volume,
  } = useRadioPlayer();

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
                {nowPlaying?.artworkUrl ? (
                  <img
                    alt={`${nowPlaying.title || "Track"} artwork`}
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
                <span className="live-radio__track-label">NOW PLAYING</span>
                <h2>{nowPlaying?.title || "Track information unavailable"}</h2>
                <p>{nowPlaying?.artist || "Artist information unavailable"}</p>
                {isPlaying && (
                  <StatusBadge className="live-radio__on-air" status="live">
                    LIVE NOW
                  </StatusBadge>
                )}
              </div>
            </div>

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
