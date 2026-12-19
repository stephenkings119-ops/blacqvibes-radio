import { useRadioPlayer } from "../live/useRadioPlayer";
import { getContentAudioUrl } from "../../utils/contentFormatters";

function EpisodePlayButton({ episode }) {
  const {
    activeMedia,
    isConnecting,
    isMediaPlaying,
    isMuted,
    playMedia,
    toggleMute,
  } = useRadioPlayer();
  const audioUrl = getContentAudioUrl(episode);
  const isCurrentEpisode =
    activeMedia?.type === "podcast" && activeMedia.id === episode.slug;
  const isPlayingCurrentEpisode = isCurrentEpisode && isMediaPlaying;
  const disabled = !audioUrl || isConnecting;

  function handlePlay() {
    if (!audioUrl) return;

    playMedia({
      artist: episode.podcastName || "",
      artworkUrl: episode.artworkUrl || "",
      id: episode.slug,
      title: episode.title,
      type: "podcast",
      url: audioUrl,
    });
  }

  function handleDownload() {
    if (!audioUrl) return;
    const link = document.createElement("a");
    link.href = audioUrl;
    link.download = `${episode.title.replace(/[^a-z0-9]+/gi, "_")}.mp3`;
    link.target = "_blank";
    link.rel = "noreferrer noopener";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  const label = !audioUrl
    ? "AUDIO UNAVAILABLE"
    : isMuted
      ? "UNMUTE EPISODE"
      : isPlayingCurrentEpisode
        ? "MUTE EPISODE"
        : isCurrentEpisode
          ? "RESUME EPISODE"
          : "PLAY EPISODE";

  return (
    <div className="episode-play-group">
      <button
        aria-label={
          !audioUrl
            ? `Audio unavailable for ${episode.title}`
            : isMuted
              ? `Unmute ${episode.title}`
              : isPlayingCurrentEpisode
                ? `Mute ${episode.title}`
                : isCurrentEpisode
                  ? `Resume ${episode.title}`
                  : `Play ${episode.title}`
        }
        className="episode-play-button"
        disabled={disabled}
        onClick={isPlayingCurrentEpisode ? toggleMute : handlePlay}
        title={!audioUrl ? "No audio source has been provided" : undefined}
        type="button"
      >
        <span aria-hidden="true">
          {isMuted ? "🔇" : isPlayingCurrentEpisode ? "🔊" : "▶"}
        </span>
        {label}
      </button>
      {audioUrl && (
        <a
          href={audioUrl}
          download={`${episode.title.replace(/[^a-z0-9]+/gi, "_")}.mp3`}
          target="_blank"
          rel="noreferrer noopener"
          className="episode-download-button"
          aria-label={`Download ${episode.title}`}
          title="Download episode"
        >
          <span aria-hidden="true">⬇</span>
          <span>DOWNLOAD</span>
        </a>
      )}
    </div>
  );
}

export default EpisodePlayButton;
