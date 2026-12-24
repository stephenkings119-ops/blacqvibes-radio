import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";
import { ContentError } from "../../components/ui/ContentState";
import GlobalLoadingScreen from "../../components/ui/GlobalLoadingScreen";
import SectionHeading from "../../components/ui/SectionHeading";
import { getShowDirectory } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import ShowArtwork from "./ShowArtwork";
import ShowScheduleList from "./ShowScheduleList";
import "./shows-page.css";

function ShowMetadata({ show }) {
  return (
    <dl className="show-metadata">
      <div>
        <dt>PRESENTER</dt>
        <dd>{show.presenterName || "Presenter to be announced"}</dd>
      </div>
      <div>
        <dt>BROADCAST</dt>
        <dd>
          <ShowScheduleList schedules={show.schedules} />
        </dd>
      </div>
    </dl>
  );
}

function FeaturedShow({ show }) {
  if (!show) {
    return (
      <div className="shows-empty shows-empty--featured">
        <span className="shows-empty__eyebrow">FEATURED SHOW</span>
        <p>No show has been featured yet.</p>
        <span>Featured shows will appear here when published.</span>
      </div>
    );
  }

  return (
    <article className="show-feature">
      <div className="show-feature__artwork">
        <ShowArtwork show={show} />
      </div>
      <div className="show-feature__content">
        <span className="show-feature__eyebrow">FEATURED SHOW</span>
        <h3>{show.title}</h3>
        <p>{show.description || "Show description coming soon."}</p>
        <ShowMetadata show={show} />
        <Button to={`/shows/${show.slug}`} variant="secondary">
          VIEW SHOW <span aria-hidden="true">↗</span>
        </Button>
      </div>
    </article>
  );
}

function ShowCard({ show }) {
  return (
    <article className="show-card">
      <div className="show-card__artwork">
        <ShowArtwork show={show} />
      </div>
      <div className="show-card__content">
        <h3>{show.title}</h3>
        <p>{show.description || "Show description coming soon."}</p>
        <ShowMetadata show={show} />
        <Link className="show-card__link" to={`/shows/${show.slug}`}>
          VIEW SHOW <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </article>
  );
}

function ShowsPage() {
  const { data: directory, error, isLoading, retry } =
    useContentQuery(getShowDirectory);

  if (isLoading || error || !directory) {
    return (
      <div className="shows-page">
        <section className="shows-section">
          <Container className="shows-section__inner">
            {isLoading ? <GlobalLoadingScreen /> : <ContentError onRetry={retry} />}
          </Container>
        </section>
      </div>
    );
  }

  const { featuredSlug, hero, items: shows } = directory;
  const featuredShow = shows.find((show) => show.slug === featuredSlug) || null;

  return (
    <div className="shows-page">
      <section aria-labelledby="shows-hero-title" className="shows-hero">
        <Container className="shows-hero__inner">
          <p className="shows-hero__eyebrow">
            {hero.eyebrowStart} <span aria-hidden="true">/</span>{" "}
            {hero.eyebrowEnd}
          </p>
          <h1 className="shows-hero__title" id="shows-hero-title">
            {hero.title}
            <span>{hero.accent}</span>
          </h1>
          <p className="shows-hero__description">{hero.description}</p>
          <Button to="/live">
            LISTEN LIVE <span aria-hidden="true">↗</span>
          </Button>
        </Container>
      </section>

      <section
        aria-labelledby="shows-featured-title"
        className="shows-section shows-section--featured"
      >
        <Container className="shows-section__inner">
          <SectionHeading
            eyebrow="ON THE FREQUENCY"
            title={<span id="shows-featured-title">FEATURED SHOW</span>}
          />
          <FeaturedShow show={featuredShow} />
        </Container>
      </section>

      <section
        aria-labelledby="shows-list-title"
        className="shows-section shows-section--directory"
      >
        <Container className="shows-section__inner">
          <SectionHeading
            eyebrow="THE LINEUP"
            title={<span id="shows-list-title">ALL SHOWS</span>}
          />

          {shows.length > 0 ? (
            <div className="shows-grid">
              {shows.map((show) => (
                <ShowCard key={show.slug} show={show} />
              ))}
            </div>
          ) : (
            <div className="shows-empty">
              <span className="shows-empty__eyebrow">SHOW DIRECTORY</span>
              <p>No shows have been published yet.</p>
              <span>
                Show details and broadcast schedules will appear here once
                available.
              </span>
            </div>
          )}
        </Container>
      </section>
    </div>
  );
}

export default ShowsPage;
