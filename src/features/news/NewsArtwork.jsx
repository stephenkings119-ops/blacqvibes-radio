function NewsArtwork({ article }) {
  if (article.imageUrl) {
    return (
      <img
        alt={article.imageAlt || article.title}
        className="news-artwork__image"
        loading="lazy"
        src={article.imageUrl}
      />
    );
  }

  return (
    <div
      aria-label="Article image unavailable"
      className="news-artwork__placeholder"
      role="img"
    >
      <span aria-hidden="true">BV</span>
      <small>IMAGE NOT PROVIDED</small>
    </div>
  );
}

export default NewsArtwork;
