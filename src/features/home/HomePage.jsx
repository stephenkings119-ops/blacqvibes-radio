import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";
import { ContentError, ContentLoading } from "../../components/ui/ContentState";
import MediaCard from "../../components/ui/MediaCard";
import SectionHeading from "../../components/ui/SectionHeading";
import StatusBadge from "../../components/ui/StatusBadge";
import { getHomePageContent } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import { useRadioPlayer } from "../live/useRadioPlayer";
import "./home-page.css";

function HomeContentSection({
  actionLabel,
  actionTo,
  emptyMessage,
  eyebrow,
  items,
  kind,
  title,
}) {
  return (
    <section
      aria-labelledby={`home-${kind}-title`}
      className={`home-section home-section--${kind}`}
    >
      <Container className="home-section__inner">
        <div className="home-section__heading">
          <SectionHeading
            eyebrow={eyebrow}
            title={<span id={`home-${kind}-title`}>{title}</span>}
          />
          <Button className="home-section__action" to={actionTo} variant="text">
            {actionLabel} <span aria-hidden="true">↗</span>
          </Button>
        </div>

        {items.length > 0 ? (
          <div className={`home-card-grid home-card-grid--${kind}`}>
            {items.map((item) => (
              <MediaCard
                description={item.description}
                eyebrow={item.eyebrow}
                href={item.href}
                imageAlt={item.imageAlt || item.title}
                imageSrc={item.imageSrc}
                key={item.id ?? item.slug ?? item.title}
                meta={item.meta}
                title={item.title}
              />
            ))}
          </div>
        ) : (
          <p className="home-section__empty">{emptyMessage}</p>
        )}
      </Container>
    </section>
  );
}

function HomePage() {
  const { hasStream } = useRadioPlayer();
  const { data: homePageContent, error, isLoading, retry } =
    useContentQuery(getHomePageContent);

  if (isLoading) {
    return (
      <div className="home-page">
        <Container>
          <ContentLoading />
        </Container>
      </div>
    );
  }

  if (error || !homePageContent) {
    return (
      <div className="home-page">
        <Container>
          <ContentError onRetry={retry} />
        </Container>
      </div>
    );
  }

  const { hero, radioFeature } = homePageContent;

  return (
    <div className="home-page">
      <section aria-labelledby="home-hero-title" className="home-hero">
        <div aria-hidden="true" className="home-hero__artwork">
          {hero.imageSrc ? (
            <img className="home-hero__image" src={hero.imageSrc} alt="" />
          ) : (
            <span className="home-hero__image-placeholder">
              BACKGROUND IMAGE PLACEHOLDER
            </span>
          )}
        </div>

        <Container className="home-hero__content">
          <p className="home-hero__eyebrow">{hero.eyebrow}</p>
          <h1 className="home-hero__title" id="home-hero-title">
            {hero.title}
            <span>{hero.accent}</span>
          </h1>
          <p className="home-hero__location">{hero.location}</p>
          <div className="home-hero__actions">
            <Button to="/live">
              LISTEN LIVE <span aria-hidden="true">↗</span>
            </Button>
            <Button to="/shows" variant="secondary">
              EXPLORE SHOWS
            </Button>
          </div>
        </Container>
        <span aria-hidden="true" className="home-hero__index">
          BV / RADIO
        </span>
      </section>

      <section
        aria-labelledby="featured-radio-title"
        className="home-radio-section"
      >
        <Container className="home-radio-section__inner">
          <div className="home-radio-section__copy">
            <span className="home-section__eyebrow">
              {radioFeature.eyebrow}
            </span>
            <SectionHeading
              className="home-radio-section__heading"
              title={
                <span id="featured-radio-title">
                  {radioFeature.title} <span>{radioFeature.accent}</span>
                </span>
              }
            />
            <p>{radioFeature.description}</p>
          </div>
          <div className="home-radio-section__action">
            <StatusBadge status={hasStream ? "ready" : "unavailable"}>
              {hasStream ? "STREAM CONFIGURED" : "STREAM URL NOT CONFIGURED"}
            </StatusBadge>
            <Button to="/live" variant="secondary">
              GO TO LIVE RADIO <span aria-hidden="true">↗</span>
            </Button>
          </div>
        </Container>
      </section>

      {homePageContent.sections.map((section) => (
        <HomeContentSection
          actionLabel={section.actionLabel}
          actionTo={section.actionTo}
          emptyMessage={section.emptyMessage}
          eyebrow={section.eyebrow}
          items={homePageContent[section.dataKey]}
          key={section.kind}
          kind={section.kind}
          title={section.title}
        />
      ))}
    </div>
  );
}

export default HomePage;
