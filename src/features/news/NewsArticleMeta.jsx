import { formatContentDate } from "../../utils/contentFormatters";

function NewsArticleMeta({ article }) {
  return (
    <div className="news-byline">
      {article.author && <span>{article.author}</span>}
      <time dateTime={article.publishedAt || undefined}>
        {formatContentDate(
          article.publishedAt,
          "Publication date to be announced",
        )}
      </time>
    </div>
  );
}

export default NewsArticleMeta;
