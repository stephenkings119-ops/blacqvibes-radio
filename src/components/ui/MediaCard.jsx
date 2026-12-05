import { Link } from "react-router-dom";

function MediaCard({
  description,
  eyebrow,
  href,
  imageAlt = "",
  imageSrc,
  meta,
  title,
}) {
  const content = (
    <>
      <div className="media-card__artwork">
        {imageSrc ? (
          <img alt={imageAlt} loading="lazy" src={imageSrc} />
        ) : (
          <span className="media-card__placeholder">ARTWORK PENDING</span>
        )}
      </div>
      <div className="media-card__body">
        {eyebrow && <span className="media-card__eyebrow">{eyebrow}</span>}
        <h3 className="media-card__title">{title}</h3>
        {description && (
          <p className="media-card__description">{description}</p>
        )}
        {meta && <span className="media-card__meta">{meta}</span>}
      </div>
    </>
  );

  if (href) {
    return (
      <Link className="media-card" to={href}>
        {content}
      </Link>
    );
  }

  return <article className="media-card">{content}</article>;
}

export default MediaCard;
