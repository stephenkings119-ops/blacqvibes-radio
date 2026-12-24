import { Link, useParams } from "react-router-dom";
import { useState } from "react";
import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";
import { ContentError } from "../../components/ui/ContentState";
import GlobalLoadingScreen from "../../components/ui/GlobalLoadingScreen";
import { siteConfig } from "../../config/site";
import { getPodcastEpisodeBySlug } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import EpisodePlayButton from "./EpisodePlayButton";
import PodcastArtwork from "./PodcastArtwork";
import {
  formatContentDate,
  formatContentDuration,
} from "../../utils/contentFormatters";
import "./podcasts-page.css";

function PodcastEpisodePage() {
  const { episodeSlug } = useParams();
  const [watchMode, setWatchMode] = useState(false);
  const { data: episode, error, isLoading, retry } =
    useContentQuery(getPodcastEpisodeBySlug, episodeSlug);

  if (isLoading || error) {
    return (
      <div className="podcasts-page">
        <section className="podcast-detail podcast-detail--unavailable">
          <Container className="podcast-detail__content">
            {isLoading ? <GlobalLoadingScreen /> : <ContentError onRetry={retry} />}
          </Container>
        </section>
      </div>
    );
  }

  if (!episode) {
    return (
      <div className="podcasts-page">
        <section
          aria-labelledby="episode-unavailable-title"
          className="podcast-detail podcast-detail--unavailable"
        >
          <Container className="podcast-detail__content">
            <span className="podcasts-hero__eyebrow">
              {siteConfig.brand.stationName}{" "}
              <span aria-hidden="true">/</span> PODCASTS
            </span>
            <h1 id="episode-unavailable-title">EPISODE NOT AVAILABLE</h1>
            <p>This episode has not been published or is no longer available.</p>
            <Button to="/podcasts" variant="secondary">
              BACK TO PODCASTS
            </Button>
          </Container>
        </section>
      </div>
    );
  }

  const videoPlayback = episode.videoUrl ? (
    <div className="podcast-detail__video-playback">
      <video
        className="podcast-detail__video"
        controls
        poster={episode.artworkUrl || undefined}
        src={episode.videoUrl}
      />
      <p className="podcast-detail__video-note">
        Watch the full episode video.
      </p>
    </div>
  ) : null;

  const audioPlayback = (
    <EpisodePlayButton episode={episode} />
  );

  return (
    <div className="podcasts-page">
      <section
        aria-labelledby="podcast-episode-title"
        className="podcast-detail"
      >
        <Container className="podcast-detail__content">
          <Link className="podcast-detail__back" to="/podcasts">
            ← ALL EPISODES
          </Link>

          <div className="podcast-detail__layout">
            <div className="podcast-detail__artwork">
              <PodcastArtwork episode={episode} />
            </div>
            <div className="podcast-detail__information">
              <span className="podcasts-hero__eyebrow">
                {episode.podcastName || siteConfig.brand.stationName}
              </span>
              <h1 id="podcast-episode-title">{episode.title}</h1>
              <p className="podcast-detail__description">
                {episode.description || "Episode description coming soon."}
              </p>
              <div className="episode-metadata episode-metadata--detail">
                <span>
                  <small>RELEASED</small>
                  {formatContentDate(episode.publishedAt)}
                </span>
                <span>
                  <small>DURATION</small>
                  {formatContentDuration(episode.duration)}
                </span>
              </div>
              {episode.category && (
                <span className="podcast-detail__category">
                  {episode.category}
                </span>
              )}
              <div className="podcast-detail__actions">
                {episode.hasVideo && (
                  <div className="playback-mode-toggle">
                    <button
                      aria-pressed={watchMode}
                      className={`playback-mode__button${watchMode ? " playback-mode__button--active" : ""}`}
                      onClick={() => setWatchMode(true)}
                      type="button"
                    >
                      WATCH VIDEO
                    </button>
                    <button
                      aria-pressed={!watchMode}
                      className={`playback-mode__button${!watchMode ? " playback-mode__button--active" : ""}`}
                      onClick={() => setWatchMode(false)}
                      type="button"
                    >
                      LISTEN AUDIO
                    </button>
                  </div>
                )}
                {episode.hasVideo ? (watchMode ? videoPlayback : audioPlayback) : audioPlayback}
                <Button to="/podcasts" variant="secondary">
                  ALL EPISODES
                </Button>
              </div>
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
}

export default PodcastEpisodePage;
