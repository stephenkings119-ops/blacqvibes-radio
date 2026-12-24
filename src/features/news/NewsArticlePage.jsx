import { Link, useParams } from "react-router-dom";
import Button from "../../components/ui/Button";
import Container from "../../components/ui/Container";
import { ContentError } from "../../components/ui/ContentState";
import GlobalLoadingScreen from "../../components/ui/GlobalLoadingScreen";
import MediaCard from "../../components/ui/MediaCard";
import SectionHeading from "../../components/ui/SectionHeading";
import { siteConfig } from "../../config/site";
import { getNewsArticlePageBySlug } from "../../data/contentRepository";
import useContentQuery from "../../data/useContentQuery";
import { formatContentDate } from "../../utils/contentFormatters";
import NewsArticleMeta from "./NewsArticleMeta";
import NewsArtwork from "./NewsArtwork";
import "./news-page.css";

function ArticleBody({ body }) {
  const paragraphs = Array.isArray(body)
    ? body
    : typeof body === "string"
      ? body.split(/\n+/)
      : [];
  const content = paragraphs.filter(
    (paragraph) => typeof paragraph === "string" && paragraph.trim(),
  );

  if (!content.length) {
    return <p className="news-article__body-empty">Article text unavailable.</p>;
  }

  return content.map((paragraph, index) => (
    <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph.trim()}</p>
  ));
}

function NewsArticlePage() {
  const { articleSlug } = useParams();
  const { data, error, isLoading, retry } =
    useContentQuery(getNewsArticlePageBySlug, articleSlug);

  if (isLoading || error) {
    return (
      <div className="news-page">
        <section className="news-article news-article--unavailable">
          <Container className="news-article__container">
            {isLoading ? <GlobalLoadingScreen /> : <ContentError onRetry={retry} />}
          </Container>
        </section>
      </div>
    );
  }

  if (!data?.article) {
    return (
      <div className="news-page">
        <section
          aria-labelledby="news-not-found-title"
          className="news-article news-article--unavailable"
        >
          <Container className="news-article__container">
            <span className="news-hero__eyebrow">
              {siteConfig.brand.stationName}{" "}
              <span aria-hidden="true">/</span> NEWS
            </span>
            <h1 id="news-not-found-title">ARTICLE NOT FOUND</h1>
            <p>
              This article is unavailable or may have been removed from the
              newsroom.
            </p>
            <Button to="/news" variant="secondary">
              BACK TO NEWS
            </Button>
          </Container>
        </section>
      </div>
    );
  }

  const { article, relatedArticles } = data;

  return (
    <div className="news-page">
      <article className="news-article">
        <Container className="news-article__container">
          <Link className="news-article__back" to="/news">
            ← ALL NEWS
          </Link>
          <header className="news-article__header">
            <span className="news-article__category">
              {article.category || "NEWS"}
            </span>
            <h1>{article.title}</h1>
            {article.excerpt && (
              <p className="news-article__excerpt">{article.excerpt}</p>
            )}
            <NewsArticleMeta article={article} />
          </header>

          <div className="news-article__artwork">
            <NewsArtwork article={article} />
          </div>

          <div className="news-article__layout">
            <div className="news-article__body">
              <ArticleBody body={article.body} />
            </div>
            <aside className="news-article__aside">
              <span>BLACQVIBES RADIO</span>
              <p>Stories and updates from across Kenya.</p>
              <Button to="/news" variant="text">
                MORE NEWS <span aria-hidden="true">↗</span>
              </Button>
            </aside>
          </div>
        </Container>
      </article>

      {relatedArticles.length > 0 && (
        <section
          aria-labelledby="related-news-title"
          className="news-section news-section--related"
        >
          <Container className="news-section__inner">
            <SectionHeading
              eyebrow="KEEP READING"
              title={<span id="related-news-title">RELATED STORIES</span>}
            />
            <div className="news-grid news-grid--related">
              {relatedArticles.map((relatedArticle) => (
                <MediaCard
                  description={relatedArticle.excerpt}
                  eyebrow={relatedArticle.category || "NEWS"}
                  href={`/news/${relatedArticle.slug}`}
                  imageAlt={relatedArticle.imageAlt || relatedArticle.title}
                  imageSrc={relatedArticle.imageUrl}
                  key={relatedArticle.slug}
                  meta={[
                    relatedArticle.author,
                    formatContentDate(
                      relatedArticle.publishedAt,
                      "Date to be announced",
                    ),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  title={relatedArticle.title}
                />
              ))}
            </div>
          </Container>
        </section>
      )}
    </div>
  );
}

export default NewsArticlePage;
