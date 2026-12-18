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
  );
}

export default EpisodePlayButton;
