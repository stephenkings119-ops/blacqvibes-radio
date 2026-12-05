import { useRadioPlayer } from "../live/useRadioPlayer";
import { getContentAudioUrl } from "../../utils/contentFormatters";

function MixPlayButton({ mix }) {
  const { activeMedia, isConnecting, isMediaPlaying, playMedia } =
    useRadioPlayer();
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
    : isPlayingCurrentMix
      ? "PAUSE MIX"
      : isCurrentMix
        ? "RESUME MIX"
        : "PLAY MIX";

  return (
    <button
      aria-label={
        !audioUrl
          ? `Audio unavailable for ${mix.title}`
          : isPlayingCurrentMix
            ? `Pause ${mix.title}`
            : isCurrentMix
              ? `Resume ${mix.title}`
              : `Play ${mix.title}`
      }
      className="mix-play-button"
      disabled={disabled}
      onClick={handlePlay}
      title={!audioUrl ? "No audio source has been provided" : undefined}
      type="button"
    >
      <span aria-hidden="true">{isPlayingCurrentMix ? "Ⅱ" : "▶"}</span>
      {label}
    </button>
  );
}

export default MixPlayButton;
