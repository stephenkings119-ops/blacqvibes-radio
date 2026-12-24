import { useEffect } from "react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";
import { ContentError } from "../../components/ui/ContentState";
import GlobalLoadingScreen from "../../components/ui/GlobalLoadingScreen";
import MediaCard from "../../components/ui/MediaCard";
import SectionHeading from "../../components/ui/SectionHeading";
import { useSiteSettings } from "../../data/siteSettingsContext.js";
import { getHomePageContent } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import { formatContentDate } from "../../utils/contentFormatters";
import { useRadioPlayer } from "../live/useRadioPlayer";
import "./home-page.css";

function StationStatus() {
  const { hasStream, radioMetadata } = useRadioPlayer();
  let modifier = "is-connecting";
  let label = "CHECKING SIGNAL";
  let detail = "Checking station status…";
  if (!hasStream) {
    modifier = "is-off";
    label = "OFF AIR";
    detail = "Station currently unavailable";
  } else if (radioMetadata) {
    if (radioMetadata.isOnline) {
      modifier = "is-on";
      label = "ON AIR";
      detail = "Streaming live now";
    } else {
      modifier = "is-off";
      label = "OFF AIR";
      detail = "Station currently unavailable";
    }
  }
  return (
    <p aria-live="polite" className={`home-status ${modifier}`} role="status">
      <span aria-hidden="true" className="home-status__dot" />
      <strong>{label}</strong>
      <span className="home-status__detail">{detail}</span>
    </p>
  );
}

function DestinationButton({ to, variant, className, children }) {
  if (typeof to === "string" && to.startsWith("https://")) {
    const classes = ["button", `button--${variant || "primary"}`, className]
      .filter(Boolean)
      .join(" ");
    return (
      <a className={classes} href={to} rel="noreferrer noopener" target="_blank">
        {children}
      </a>
    );
  }
  return (
    <Button className={className} to={to} variant={variant}>
      {children}
    </Button>
  );
}

function HeadlineWithAccent({ text }) {
  const value = (text || "").trim();
  const words = value.split(/\s+/).filter(Boolean);
  if (words.length < 2) return <>{value}</>;
  const accent = words[words.length - 1];
  const lead = words.slice(0, -1).join(" ");
  return (
    <>
      {lead} <span>{accent}</span>
    </>
  );
}

function scheduleLabel(schedules) {
  const schedule = (schedules || [])[0];
  if (!schedule) return null;
  const days = (schedule.days || []).map((day) => String(day).slice(0, 3)).join(", ");
  const time = schedule.endTime
    ? `${schedule.startTime}–${schedule.endTime}`
    : schedule.startTime;
  return [days, time].filter(Boolean).join(" · ");
}

function FeatureCard({ item, metaLine }) {
  return (
    <Link className="home-feature-card" to={item.href}>
      <span className="home-feature-card__media">
        {item.imageSrc ? (
          <img alt={item.imageAlt || item.title} loading="lazy" src={item.imageSrc} />
        ) : (
          <span className="home-feature-card__placeholder" aria-hidden="true">BV</span>
        )}
      </span>
      <span className="home-feature-card__body">
        <span className="home-feature-card__eyebrow">{item.eyebrow}</span>
        <span className="home-feature-card__title">{item.title}</span>
        {item.description && (
          <span className="home-feature-card__description">{item.description}</span>
        )}
        {metaLine && <span className="home-feature-card__meta">{metaLine}</span>}
        <span className="home-feature-card__cta">
          {item.eyebrow === "NEWS" || item.eyebrow === "STAY INFORMED" ? "READ STORY" : "EXPLORE"} <span aria-hidden="true">↗</span>
        </span>
      </span>
    </Link>
  );
}

function SectionShell({ section, children }) {
  return (
    <section
      aria-labelledby={`home-${section.key}-title`}
      className={`home-section home-section--${section.key}`}
      data-reveal=""
    >
      <Container className="home-section__inner">
        <div className="home-section__heading">
          <div className="home-section__heading-text">
            <SectionHeading
              eyebrow={section.eyebrow}
              title={<span id={`home-${section.key}-title`}>{section.title}</span>}
            />
            {section.description && <p className="home-section__description">{section.description}</p>}
          </div>
          {section.actionLabel && section.actionTo && (
            <DestinationButton className="home-section__action" to={section.actionTo} variant="text">
              {section.actionLabel} <span aria-hidden="true">↗</span>
            </DestinationButton>
          )}
        </div>
        {children}
      </Container>
    </section>
  );
}

function EmptyState({ message }) {
  return <p className="home-section__empty">{message}</p>;
}

function ShowsSection({ section, items }) {
  const [first, ...rest] = items;
  const meta = [
    first?.presenterName,
    scheduleLabel(first?.schedules),
  ].filter(Boolean).join(" · ");
  return (
    <SectionShell section={section}>
      {items.length ? (
        <>
          <FeatureCard item={first} metaLine={meta} />
          {rest.length > 0 && (
            <div className="home-card-grid home-card-grid--shows">
              {rest.map((item) => (
                <MediaCard
                  description={item.description}
                  eyebrow={item.eyebrow}
                  href={item.href}
                  imageAlt={item.imageAlt || item.title}
                  imageSrc={item.imageSrc}
                  key={item.id ?? item.title}
                  meta={[item.presenterName, scheduleLabel(item.schedules)].filter(Boolean).join(" · ") || null}
                  title={item.title}
                />
              ))}
            </div>
          )}
        </>
      ) : (
        <EmptyState message={section.emptyMessage} />
      )}
    </SectionShell>
  );
}

function PresentersSection({ section, items }) {
  return (
    <SectionShell section={section}>
      {items.length ? (
        <div className="home-card-grid home-card-grid--presenters">
          {items.map((item) => (
            <MediaCard
              description={item.bio}
              eyebrow="PRESENTER"
              imageAlt={item.imageAlt || item.name}
              imageSrc={item.imageSrc}
              key={item.id ?? item.name}
              title={item.name}
            />
          ))}
        </div>
      ) : (
        <EmptyState message={section.emptyMessage} />
      )}
    </SectionShell>
  );
}

function CardsSection({ section, items, kind }) {
  return (
    <SectionShell section={section}>
      {items.length ? (
        <div className={`home-card-grid home-card-grid--${kind}`}>
          {items.map((item) => (
            <MediaCard
              description={item.description}
              eyebrow={item.eyebrow}
              href={item.href}
              imageAlt={item.imageAlt || item.title}
              imageSrc={item.imageSrc}
              key={item.id ?? item.title}
              meta={item.meta}
              title={item.title}
            />
          ))}
        </div>
      ) : (
        <EmptyState message={section.emptyMessage} />
      )}
    </SectionShell>
  );
}

function NewsSection({ section, items }) {
  const [first, ...rest] = items;
  const meta = [formatContentDate(first?.publishedAt), first?.meta]
    .filter(Boolean)
    .join(" · ");
  return (
    <SectionShell section={section}>
      {items.length ? (
        <>
          <FeatureCard item={first} metaLine={meta} />
          {rest.length > 0 && (
            <div className="home-card-grid home-card-grid--news">
              {rest.map((item) => (
                <MediaCard
                  description={item.description}
                  eyebrow={item.eyebrow}
                  href={item.href}
                  imageAlt={item.imageAlt || item.title}
                  imageSrc={item.imageSrc}
                  key={item.id ?? item.title}
                  meta={formatContentDate(item.publishedAt) || item.meta}
                  title={item.title}
                />
              ))}
            </div>
          )}
        </>
      ) : (
        <EmptyState message={section.emptyMessage} />
      )}
    </SectionShell>
  );
}

function CtaSection({ section, heroImageSrc, stationDescription }) {
  return (
    <section
      aria-labelledby="home-cta-title"
      className="home-cta"
      data-reveal=""
    >
      <div aria-hidden="true" className="home-cta__artwork">
        {heroImageSrc ? (
          <img alt="" loading="lazy" src={heroImageSrc} />
        ) : (
          <span className="home-cta__watermark">BV</span>
        )}
      </div>
      <Container className="home-cta__inner">
        <img
          alt=""
          className="home-cta__logo"
          decoding="async"
          height="841"
          sizes="72px"
          src="/logo-320.png"
          srcSet="/logo-320.png 320w, /logo.png 900w"
          width="900"
        />
        <p className="home-section__eyebrow">{section.eyebrow}</p>
        <h2 className="home-cta__title" id="home-cta-title">
          <HeadlineWithAccent text={section.title} />
        </h2>
        <p className="home-cta__description">
          {section.description || stationDescription}
        </p>
        <StationStatus />
        <DestinationButton to={section.actionTo || "/live"}>
          {section.actionLabel || "LISTEN LIVE"} <span aria-hidden="true">↗</span>
        </DestinationButton>
      </Container>
    </section>
  );
}

function HomePage() {
  const { brand, station } = useSiteSettings();
  const { data: homePageContent, error, isLoading, retry } =
    useContentQuery(getHomePageContent);

  useEffect(() => {
    if (isLoading || !homePageContent) return undefined;
    const elements = document.querySelectorAll("[data-reveal]");
    if (!elements.length || !("IntersectionObserver" in window)) {
      elements.forEach((element) => element.classList.add("is-visible"));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -6% 0px" },
    );
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [homePageContent, isLoading]);

  if (isLoading) {
    return (
      <div className="home-page">
        <Container>
          <GlobalLoadingScreen />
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

  const { hero, sections } = homePageContent || {};
  const safeHero = hero || {
    eyebrow: "ONLINE RADIO · MUSIC · ENTERTAINMENT",
    headline: siteConfig.station.footerTagline,
    description: station?.description,
    imageSrc: null,
    imageAlt: "",
    primary: { label: "LISTEN LIVE", to: "/live" },
    secondary: { label: "EXPLORE SHOWS", to: "/shows" },
  };
  const safeSections = Array.isArray(sections) ? sections : [];

  const itemsByKey = {
    shows: homePageContent?.featuredShows || [],
    presenters: homePageContent?.featuredPresenters || [],
    podcasts: homePageContent?.latestPodcasts || [],
    mixes: homePageContent?.featuredMixes || [],
    news: homePageContent?.latestNews || [],
  };

  return (
    <div className="home-page">
      <section aria-labelledby="home-hero-title" className="home-hero">
        <div aria-hidden="true" className="home-hero__artwork">
          {safeHero.imageSrc ? (
            <img
              alt=""
              className="home-hero__image"
              fetchPriority="high"
              src={safeHero.imageSrc}
            />
          ) : (
            <img
              alt=""
              className="home-hero__watermark"
              decoding="async"
              src="/logo.png"
            />
          )}
        </div>

        <Container className="home-hero__content">
          <div className="home-hero__brand">
            <img
              alt=""
              className="home-hero__logo"
              decoding="async"
              height="841"
              sizes="(max-width: 40rem) 56px, 72px"
              src="/logo-320.png"
              srcSet="/logo-320.png 320w, /logo.png 900w"
              width="900"
            />
            <span className="home-hero__brand-text">
              <strong>{brand.stationName}</strong>
              <span>{brand.descriptor}</span>
            </span>
          </div>
          <p className="home-hero__eyebrow">{safeHero.eyebrow}</p>
          <h1 className="home-hero__title" id="home-hero-title">
            <HeadlineWithAccent text={safeHero.headline} />
          </h1>
          <p className="home-hero__description">
            {safeHero.description || station?.description}
          </p>
          <div className="home-hero__actions">
            <DestinationButton to={safeHero.primary.to}>
              {safeHero.primary.label} <span aria-hidden="true">↗</span>
            </DestinationButton>
            <DestinationButton to={safeHero.secondary.to} variant="secondary">
              {safeHero.secondary.label}
            </DestinationButton>
          </div>
          <StationStatus />
        </Container>
        <span aria-hidden="true" className="home-hero__index">
          {brand.location} / ONLINE
        </span>
      </section>

      {(safeSections || [])
        .filter((section) => section.visible !== false)
        .map((section) => {
          try {
            switch (section.key) {
              case "shows":
                return <ShowsSection items={itemsByKey.shows} key={section.key} section={section} />;
              case "presenters":
                return <PresentersSection items={itemsByKey.presenters} key={section.key} section={section} />;
              case "podcasts":
                return <CardsSection items={itemsByKey.podcasts} key={section.key} kind="podcasts" section={section} />;
              case "mixes":
                return <CardsSection items={itemsByKey.mixes} key={section.key} kind="mixes" section={section} />;
              case "news":
                return <NewsSection items={itemsByKey.news} key={section.key} section={section} />;
              case "cta":
                return (
                  <CtaSection
                    heroImageSrc={safeHero.imageSrc}
                    key={section.key}
                    section={section}
                    stationDescription={station?.description}
                  />
                );
              default:
                return null;
            }
          } catch {
            // A section rendering error must not blank the entire homepage.
            return null;
          }
        })}
    </div>
  );
}

export default HomePage;
