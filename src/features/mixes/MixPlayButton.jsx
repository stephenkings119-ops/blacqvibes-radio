import { useRadioPlayer } from "../live/useRadioPlayer";
import { getContentAudioUrl } from "../../utils/contentFormatters";

function MixPlayButton({ mix }) {
  const {
    activeMedia,
    isConnecting,
    isMediaPlaying,
    isMuted,
    playMedia,
    toggleMute,
  } = useRadioPlayer();
  const audioUrl = getContentAudioUrl(mix);
  const isCurrentMix = activeMedia?.type === "mix" && activeMedia.id === mix.slug;
  const isPlayingCurrentMix = isCurrentMix && isMediaPlaying;
  const disabled = !audioUrl || isConnecting;

  function handlePlay() {
    if (!audioUrl) return;

    playMedia({
      artist: mix.djName || "",
      artworkUrl: mix.artworkUrl || "",
      id: mix.slug,
      title: mix.title,
      type: "mix",
      url: audioUrl,
    });
  }

  const label = !audioUrl
    ? "AUDIO UNAVAILABLE"
    : isMuted
      ? "UNMUTE MIX"
      : isPlayingCurrentMix
        ? "MUTE MIX"
        : isCurrentMix
          ? "RESUME MIX"
          : "PLAY MIX";

  return (
    <button
      aria-label={
        !audioUrl
          ? `Audio unavailable for ${mix.title}`
          : isMuted
            ? `Unmute ${mix.title}`
            : isPlayingCurrentMix
              ? `Mute ${mix.title}`
              : isCurrentMix
                ? `Resume ${mix.title}`
                : `Play ${mix.title}`
      }
      className="mix-play-button"
      disabled={disabled}
      onClick={isPlayingCurrentMix ? toggleMute : handlePlay}
      title={!audioUrl ? "No audio source has been provided" : undefined}
      type="button"
    >
      <span aria-hidden="true">
        {isMuted ? "🔇" : isPlayingCurrentMix ? "🔊" : "▶"}
      </span>
      {label}
    </button>
  );
}

export default MixPlayButton;
