function MixArtwork({ mix }) {
  if (mix.artworkUrl) {
    return (
      <img
        alt={mix.artworkAlt || `${mix.title} artwork`}
        className="mix-artwork"
        loading="lazy"
        src={mix.artworkUrl}
      />
    );
  }

  return (
    <div
      aria-label={`${mix.title} artwork unavailable`}
      className="mix-artwork mix-artwork--placeholder"
      role="img"
    >
      <span aria-hidden="true">BV</span>
      <small>ARTWORK PENDING</small>
    </div>
  );
}

export default MixArtwork;
