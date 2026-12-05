function PodcastArtwork({ episode }) {
  if (episode.artworkUrl) {
    return (
      <img
        alt={episode.artworkAlt || `${episode.title} artwork`}
        className="podcast-artwork"
        loading="lazy"
        src={episode.artworkUrl}
      />
    );
  }

  return (
    <div
      aria-label={`${episode.title} artwork unavailable`}
      className="podcast-artwork podcast-artwork--placeholder"
      role="img"
    >
      <span aria-hidden="true">BV</span>
      <small>ARTWORK PENDING</small>
    </div>
  );
}

export default PodcastArtwork;
