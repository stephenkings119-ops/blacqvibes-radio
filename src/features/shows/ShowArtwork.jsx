function ShowArtwork({ show }) {
  if (show.artworkUrl) {
    return (
      <img
        alt={show.artworkAlt || `${show.title} artwork`}
        className="show-artwork"
        loading="lazy"
        src={show.artworkUrl}
      />
    );
  }

  return (
    <div
      aria-label={`${show.title} artwork unavailable`}
      className="show-artwork show-artwork--placeholder"
      role="img"
    >
      <span aria-hidden="true">BV</span>
      <small>ARTWORK PENDING</small>
    </div>
  );
}

export default ShowArtwork;
