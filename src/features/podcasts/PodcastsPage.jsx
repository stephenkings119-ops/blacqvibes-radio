import { useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";
import { ContentError } from "../../components/ui/ContentState";
import GlobalLoadingScreen from "../../components/ui/GlobalLoadingScreen";
import SectionHeading from "../../components/ui/SectionHeading";
import { getPodcastDirectory } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import EpisodePlayButton from "./EpisodePlayButton";
import PodcastArtwork from "./PodcastArtwork";
import {
  formatContentDate,
  formatContentDuration,
} from "../../utils/contentFormatters";
import "./podcasts-page.css";

function EpisodeMetadata({ episode }) {
  return (
    <div className="episode-metadata">
      <span>
        <small>RELEASED</small>
        {formatContentDate(episode.publishedAt)}
      </span>
      <span>
        <small>DURATION</small>
        {formatContentDuration(episode.duration)}
      </span>
    </div>
  );
}

function FeaturedEpisode({ episode }) {
  if (!episode) {
    return (
      <div className="podcasts-empty podcasts-empty--featured">
        <span className="podcasts-empty__eyebrow">FEATURED EPISODE</span>
        <p>No episode has been featured yet.</p>
        <span>Featured podcast episodes will appear here when published.</span>
      </div>
    );
  }

  return (
    <article className="podcast-feature">
      <div className="podcast-feature__artwork">
        <PodcastArtwork episode={episode} />
      </div>
      <div className="podcast-feature__content">
        <span className="podcast-feature__eyebrow">FEATURED EPISODE</span>
        <span className="podcast-feature__show">
          {episode.podcastName || "Podcast name unavailable"}
        </span>
        <h3>{episode.title}</h3>
        <p>{episode.description || "Episode description coming soon."}</p>
        <EpisodeMetadata episode={episode} />
        <div className="podcast-feature__actions">
          {episode.hasVideo && (
            <span className="episode-card__video-badge">VIDEO</span>
          )}
          <EpisodePlayButton episode={episode} />
          <Button to={`/podcasts/${episode.slug}`} variant="secondary">
            EPISODE DETAILS <span aria-hidden="true">↗</span>
          </Button>
        </div>
      </div>
    </article>
  );
}

function EpisodeCard({ episode }) {
  return (
    <article className="episode-card">
      <Link
        aria-label={`View ${episode.title}`}
        className="episode-card__artwork"
        to={`/podcasts/${episode.slug}`}
      >
        <PodcastArtwork episode={episode} />
      </Link>
      <div className="episode-card__content">
        <span className="episode-card__show">
          {episode.podcastName || "Podcast name unavailable"}
        </span>
        <h3>
          <Link to={`/podcasts/${episode.slug}`}>{episode.title}</Link>
        </h3>
        <p>{episode.description || "Episode description coming soon."}</p>
        <EpisodeMetadata episode={episode} />
        <div className="episode-card__actions">
          {episode.hasVideo && (
            <span className="episode-card__video-badge">VIDEO</span>
          )}
          <EpisodePlayButton episode={episode} />
          <Link className="episode-card__details" to={`/podcasts/${episode.slug}`}>
            DETAILS <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
    </article>
  );
}

function PodcastsPage() {
  const [activeCategory, setActiveCategory] = useState(null);
  const { data: directory, error, isLoading, retry } =
    useContentQuery(getPodcastDirectory);

  if (isLoading || error || !directory) {
    return (
      <div className="podcasts-page">
        <section className="podcasts-section">
          <Container className="podcasts-section__inner">
            {isLoading ? <GlobalLoadingScreen /> : <ContentError onRetry={retry} />}
          </Container>
        </section>
      </div>
    );
  }

  const { featuredSlug, hero, items: episodes } = directory;
  const featuredEpisode =
    episodes.find((episode) => episode.slug === featuredSlug) || null;
  const categories = [
    ...new Set(episodes.map((episode) => episode.category).filter(Boolean)),
  ];
  const visibleEpisodes =
    activeCategory === null
      ? episodes
      : episodes.filter((episode) => episode.category === activeCategory);

  return (
    <div className="podcasts-page">
      <section
        aria-labelledby="podcasts-hero-title"
        className="podcasts-hero"
      >
        <Container className="podcasts-hero__inner">
          <p className="podcasts-hero__eyebrow">
            {hero.eyebrowStart} <span aria-hidden="true">/</span>{" "}
            {hero.eyebrowEnd}
          </p>
          <h1 className="podcasts-hero__title" id="podcasts-hero-title">
            {hero.title}
            <span>{hero.accent}</span>
          </h1>
          <p className="podcasts-hero__description">{hero.description}</p>
          <Button to="/live">
            LISTEN LIVE <span aria-hidden="true">↗</span>
          </Button>
        </Container>
      </section>

      <section
        aria-labelledby="podcasts-featured-title"
        className="podcasts-section podcasts-section--featured"
      >
        <Container className="podcasts-section__inner">
          <SectionHeading
            eyebrow="EDITOR'S PICK"
            title={<span id="podcasts-featured-title">FEATURED EPISODE</span>}
          />
          <FeaturedEpisode episode={featuredEpisode} />
        </Container>
      </section>

      <section
        aria-labelledby="podcasts-episodes-title"
        className="podcasts-section podcasts-section--episodes"
      >
        <Container className="podcasts-section__inner">
          <SectionHeading
            eyebrow="LISTEN WHENEVER"
            title={<span id="podcasts-episodes-title">ALL EPISODES</span>}
          />

          {categories.length > 0 && (
            <div
              aria-label="Filter podcast episodes"
              className="podcasts-filters"
              role="group"
            >
              <button
                aria-pressed={activeCategory === null}
                className="podcasts-filter"
                onClick={() => setActiveCategory(null)}
                type="button"
              >
                ALL
              </button>
              {categories.map((category) => (
                <button
                  aria-pressed={activeCategory === category}
                  className="podcasts-filter"
                  key={category}
                  onClick={() => setActiveCategory(category)}
                  type="button"
                >
                  {category}
                </button>
              ))}
            </div>
          )}

          {visibleEpisodes.length > 0 ? (
            <div className="episodes-grid">
              {visibleEpisodes.map((episode) => (
                <EpisodeCard episode={episode} key={episode.slug} />
              ))}
            </div>
          ) : (
            <div className="podcasts-empty">
              <span className="podcasts-empty__eyebrow">EPISODE LIBRARY</span>
              <p>
                {episodes.length === 0
                  ? "No podcast episodes have been published yet."
                  : "No episodes are available in this category."}
              </p>
              <span>
                Published episodes, descriptions and audio will appear here
                when available.
              </span>
            </div>
          )}
        </Container>
      </section>
    </div>
  );
}

export default PodcastsPage;
