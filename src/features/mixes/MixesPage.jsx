import { useState } from "react";
import { Link } from "react-router-dom";
import Container from "../../components/ui/Container";
import { ContentError } from "../../components/ui/ContentState";
import GlobalLoadingScreen from "../../components/ui/GlobalLoadingScreen";
import SectionHeading from "../../components/ui/SectionHeading";
import { getMixDirectory } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import MixArtwork from "./MixArtwork";
import MixPlayButton from "./MixPlayButton";
import {
  formatContentDate,
  formatContentDuration,
} from "../../utils/contentFormatters";
import "./mixes-page.css";

function MixMetadata({ mix }) {
  return (
    <div className="mix-metadata">
      <span>
        <small>GENRE</small>
        {mix.genre || "Genre to be announced"}
      </span>
      <span>
        <small>DURATION</small>
        {formatContentDuration(mix.duration)}
      </span>
      <span>
        <small>RELEASED</small>
        {formatContentDate(mix.releasedAt, "Release date to be announced")}
      </span>
    </div>
  );
}

function FeaturedMix({ mix }) {
  if (!mix) {
    return (
      <div className="mixes-empty mixes-empty--featured">
        <span className="mixes-empty__eyebrow">FEATURED MIX</span>
        <p>No mix has been featured yet.</p>
        <span>Featured DJ mixes will appear here when published.</span>
      </div>
    );
  }

  return (
    <article className="mix-feature">
      <div className="mix-feature__artwork">
        <MixArtwork mix={mix} />
      </div>
      <div className="mix-feature__content">
        <span className="mix-feature__eyebrow">FEATURED MIX</span>
        <h3>{mix.title}</h3>
        <span className="mix-feature__dj">
          {mix.djName || "DJ/creator to be announced"}
        </span>
        <p>{mix.description || "Mix description coming soon."}</p>
        <MixMetadata mix={mix} />
        <div className="mix-feature__actions">
          <MixPlayButton mix={mix} />
          <Link className="mix-details-link" to={`/mixes/${mix.slug}`}>
            MIX DETAILS <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
    </article>
  );
}

function MixCard({ mix }) {
  return (
    <article className="mix-card">
      <Link
        aria-label={`View ${mix.title}`}
        className="mix-card__artwork"
        to={`/mixes/${mix.slug}`}
      >
        <MixArtwork mix={mix} />
      </Link>
      <div className="mix-card__content">
        <span className="mix-card__dj">
          {mix.djName || "DJ/creator to be announced"}
        </span>
        <h3>
          <Link to={`/mixes/${mix.slug}`}>{mix.title}</Link>
        </h3>
        <p>{mix.description || "Mix description coming soon."}</p>
        <MixMetadata mix={mix} />
        <div className="mix-card__actions">
          <MixPlayButton mix={mix} />
          <Link className="mix-details-link" to={`/mixes/${mix.slug}`}>
            DETAILS <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
    </article>
  );
}

function MixesPage() {
  const [activeGenre, setActiveGenre] = useState(null);
  const { data: directory, error, isLoading, retry } =
    useContentQuery(getMixDirectory);

  if (isLoading || error || !directory) {
    return (
      <div className="mixes-page">
        <section className="mixes-section">
          <Container className="mixes-section__inner">
            {isLoading ? <GlobalLoadingScreen /> : <ContentError onRetry={retry} />}
          </Container>
        </section>
      </div>
    );
  }

  const { featuredSlug, hero, items: mixes } = directory;
  const featuredMix =
    mixes.find((mix) => mix.slug === featuredSlug) || null;
  const genres = [
    ...new Set(mixes.map((mix) => mix.genre).filter(Boolean)),
  ];
  const visibleMixes =
    activeGenre === null
      ? mixes
      : mixes.filter((mix) => mix.genre === activeGenre);

  return (
    <div className="mixes-page">
      <section aria-labelledby="mixes-hero-title" className="mixes-hero">
        <Container className="mixes-hero__inner">
          <p className="mixes-hero__eyebrow">
            {hero.eyebrowStart} <span aria-hidden="true">/</span>{" "}
            {hero.eyebrowEnd}
          </p>
          <h1 className="mixes-hero__title" id="mixes-hero-title">
            {hero.title}
            <span>{hero.accent}</span>
          </h1>
          <p className="mixes-hero__description">{hero.description}</p>
          <a className="mixes-hero__link button button--secondary" href="#mix-library">
            EXPLORE MIXES <span aria-hidden="true">↓</span>
          </a>
        </Container>
      </section>

      <section
        aria-labelledby="mix-featured-title"
        className="mixes-section mixes-section--featured"
      >
        <Container className="mixes-section__inner">
          <SectionHeading
            eyebrow="SELECTED SOUND"
            title={<span id="mix-featured-title">FEATURED MIX</span>}
          />
          <FeaturedMix mix={featuredMix} />
        </Container>
      </section>

      <section
        aria-labelledby="mix-library-title"
        className="mixes-section mixes-section--library"
        id="mix-library"
      >
        <Container className="mixes-section__inner">
          <SectionHeading
            eyebrow="THE COLLECTION"
            title={<span id="mix-library-title">ALL MIXES</span>}
          />

          {genres.length > 0 && (
            <div
              aria-label="Filter mixes by genre"
              className="mixes-filters"
              role="group"
            >
              <button
                aria-pressed={activeGenre === null}
                className="mixes-filter"
                onClick={() => setActiveGenre(null)}
                type="button"
              >
                ALL
              </button>
              {genres.map((genre) => (
                <button
                  aria-pressed={activeGenre === genre}
                  className="mixes-filter"
                  key={genre}
                  onClick={() => setActiveGenre(genre)}
                  type="button"
                >
                  {genre}
                </button>
              ))}
            </div>
          )}

          {visibleMixes.length > 0 ? (
            <div className="mixes-grid">
              {visibleMixes.map((mix) => (
                <MixCard key={mix.slug} mix={mix} />
              ))}
            </div>
          ) : (
            <div className="mixes-empty">
              <span className="mixes-empty__eyebrow">MIX LIBRARY</span>
              <p>
                {mixes.length === 0
                  ? "No mixes have been published yet."
                  : "No mixes are available in this genre."}
              </p>
              <span>
                Mix artwork, details and audio will appear here when available.
              </span>
            </div>
          )}
        </Container>
      </section>
    </div>
  );
}

export default MixesPage;
