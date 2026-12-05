import { useRadioPlayer } from "../live/useRadioPlayer";
import { getContentAudioUrl } from "../../utils/contentFormatters";

function EpisodePlayButton({ episode }) {
  const {
    activeMedia,
    isConnecting,
    isMediaPlaying,
    playMedia,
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

  const label = !audioUrl
    ? "AUDIO UNAVAILABLE"
    : isPlayingCurrentEpisode
      ? "PAUSE EPISODE"
      : isCurrentEpisode
        ? "RESUME EPISODE"
        : "PLAY EPISODE";

  return (
    <button
      aria-label={
        !audioUrl
          ? `Audio unavailable for ${episode.title}`
          : isPlayingCurrentEpisode
            ? `Pause ${episode.title}`
            : isCurrentEpisode
              ? `Resume ${episode.title}`
              : `Play ${episode.title}`
      }
      className="episode-play-button"
      disabled={disabled}
      onClick={handlePlay}
      title={!audioUrl ? "No audio source has been provided" : undefined}
      type="button"
    >
      <span aria-hidden="true">
        {isPlayingCurrentEpisode ? "Ⅱ" : "▶"}
      </span>
      {label}
    </button>
  );
}

export default EpisodePlayButton;
