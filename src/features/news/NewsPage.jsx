import { useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";
import { ContentError } from "../../components/ui/ContentState";
import GlobalLoadingScreen from "../../components/ui/GlobalLoadingScreen";
import MediaCard from "../../components/ui/MediaCard";
import SectionHeading from "../../components/ui/SectionHeading";
import { siteConfig } from "../../config/site";
import { getNewsDirectory } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import { formatContentDate } from "../../utils/contentFormatters";
import NewsArticleMeta from "./NewsArticleMeta";
import NewsArtwork from "./NewsArtwork";
import "./news-page.css";

function getArticleSearchText(article) {
  const body = Array.isArray(article.body)
    ? article.body.join(" ")
    : article.body || "";

  return [
    article.title,
    article.excerpt,
    body,
    article.category,
    article.author,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function FeaturedArticle({ article }) {
  if (!article) {
    return (
      <div className="news-empty news-empty--featured">
        <span className="news-empty__eyebrow">FEATURED STORY</span>
        <p>No article has been featured yet.</p>
        <span>Featured news will appear here when published.</span>
      </div>
    );
  }

  return (
    <article className="news-feature">
      <Link
        aria-label={`Read ${article.title}`}
        className="news-feature__artwork"
        to={`/news/${article.slug}`}
      >
        <NewsArtwork article={article} />
      </Link>
      <div className="news-feature__content">
        <span className="news-feature__category">
          {article.category || "NEWS"}
        </span>
        <h3>
          <Link to={`/news/${article.slug}`}>{article.title}</Link>
        </h3>
        {article.excerpt && <p>{article.excerpt}</p>}
        <NewsArticleMeta article={article} />
        <Button to={`/news/${article.slug}`} variant="secondary">
          READ STORY <span aria-hidden="true">↗</span>
        </Button>
      </div>
    </article>
  );
}

function NewsArticleCard({ article }) {
  const meta = [
    article.author,
    formatContentDate(article.publishedAt, "Date to be announced"),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <MediaCard
      description={article.excerpt}
      eyebrow={article.category || "NEWS"}
      href={`/news/${article.slug}`}
      imageAlt={article.imageAlt || article.title}
      imageSrc={article.imageUrl}
      meta={meta}
      title={article.title}
    />
  );
}

function NewsPage() {
  const [activeCategory, setActiveCategory] = useState(null);
  const [search, setSearch] = useState("");
  const { data: directory, error, isLoading, retry } =
    useContentQuery(getNewsDirectory);

  if (isLoading || error || !directory) {
    return (
      <div className="news-page">
        <section className="news-section">
          <Container className="news-section__inner">
            {isLoading ? <GlobalLoadingScreen /> : <ContentError onRetry={retry} />}
          </Container>
        </section>
      </div>
    );
  }

  const { featuredSlug, hero, items: articles } = directory;
  const featuredArticle =
    articles.find((article) => article.slug === featuredSlug) || null;
  const categories = [
    ...new Set(articles.map((article) => article.category).filter(Boolean)),
  ];
  const normalizedSearch = search.trim().toLowerCase();
  const visibleArticles = articles.filter((article) => {
    const matchesCategory =
      activeCategory === null || article.category === activeCategory;
    const matchesSearch =
      !normalizedSearch ||
      getArticleSearchText(article).includes(normalizedSearch);

    return matchesCategory && matchesSearch;
  });

  return (
    <div className="news-page">
      <section aria-labelledby="news-hero-title" className="news-hero">
        <Container className="news-hero__inner">
          <p className="news-hero__eyebrow">
            {hero.eyebrowStart} <span aria-hidden="true">/</span>{" "}
            {hero.eyebrowEnd}
          </p>
          <h1 className="news-hero__title" id="news-hero-title">
            {hero.title}
            <span>{hero.accent}</span>
          </h1>
          <p className="news-hero__description">{hero.description}</p>
        </Container>
      </section>

      <section
        aria-labelledby="news-featured-title"
        className="news-section news-section--featured"
      >
        <Container className="news-section__inner">
          <SectionHeading
            eyebrow="THE EDITOR'S PICK"
            title={<span id="news-featured-title">FEATURED STORY</span>}
          />
          <FeaturedArticle article={featuredArticle} />
        </Container>
      </section>

      <section
        aria-labelledby="news-library-title"
        className="news-section news-section--library"
      >
        <Container className="news-section__inner">
          <div className="news-library__heading">
            <SectionHeading
              eyebrow="LATEST STORIES"
              title={<span id="news-library-title">THE NEWSROOM</span>}
            />
            <span className="news-library__station">
              {siteConfig.brand.stationName}
            </span>
          </div>

          <div className="news-controls">
            <label className="news-search">
              <span>SEARCH STORIES</span>
              <input
                autoComplete="off"
                onChange={(event) => setSearch(event.currentTarget.value)}
                placeholder="Search by title, topic or author"
                type="search"
                value={search}
              />
            </label>

            {categories.length > 0 && (
              <div
                aria-label="Filter news by category"
                className="news-filters"
                role="group"
              >
                <button
                  aria-pressed={activeCategory === null}
                  className="news-filter"
                  onClick={() => setActiveCategory(null)}
                  type="button"
                >
                  ALL
                </button>
                {categories.map((category) => (
                  <button
                    aria-pressed={activeCategory === category}
                    className="news-filter"
                    key={category}
                    onClick={() => setActiveCategory(category)}
                    type="button"
                  >
                    {category}
                  </button>
                ))}
              </div>
            )}
          </div>

          {visibleArticles.length > 0 ? (
            <div className="news-grid">
              {visibleArticles.map((article) => (
                <NewsArticleCard article={article} key={article.slug} />
              ))}
            </div>
          ) : (
            <div className="news-empty">
              <span className="news-empty__eyebrow">THE NEWSROOM</span>
              <p>
                {articles.length === 0
                  ? "No news articles have been published yet."
                  : "No articles match your search or category."}
              </p>
              <span>
                News stories, interviews and station updates will appear here
                when available.
              </span>
              {(search || activeCategory) && (
                <button
                  className="news-clear"
                  onClick={() => {
                    setSearch("");
                    setActiveCategory(null);
                  }}
                  type="button"
                >
                  CLEAR SEARCH AND FILTERS
                </button>
              )}
            </div>
          )}
        </Container>
      </section>
    </div>
  );
}

export default NewsPage;
