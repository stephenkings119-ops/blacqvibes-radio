import { useEffect, useRef, useState } from "react";
import { RADIO_STREAM_URL } from "../../config/radio";
import { useSiteSettings } from "../../data/siteSettingsContext.js";
import RadioPlayerContext from "./radioPlayerContext";
import { getNowPlayingUrl, mapAzuraCastNowPlaying } from "./nowPlaying";

const NOW_PLAYING_POLL_INTERVAL_MS = 15000;

const playbackStatus = {
  unavailable: { label: "STREAM UNAVAILABLE", badge: "unavailable" },
  ready: { label: "READY TO LISTEN", badge: "ready" },
  connecting: { label: "CONNECTING", badge: "connecting" },
  playing: { label: "LISTENING LIVE", badge: "live" },
  paused: { label: "PAUSED", badge: "paused" },
  offline: { label: "STREAM OFFLINE", badge: "error" },
  error: { label: "PLAYBACK ERROR", badge: "error" },
};

const mediaStatus = {
  podcast: {
    playing: { label: "PODCAST PLAYING", badge: "ready" },
    offline: { label: "EPISODE OFFLINE", badge: "error" },
    error: { label: "EPISODE PLAYBACK ERROR", badge: "error" },
  },
  mix: {
    playing: { label: "MIX PLAYING", badge: "ready" },
    offline: { label: "MIX OFFLINE", badge: "error" },
    error: { label: "MIX PLAYBACK ERROR", badge: "error" },
  },
};

export function RadioPlayerProvider({ children }) {
  const { radioStreamUrl } = useSiteSettings();
  const audioRef = useRef(null);
  const [activeMediaOverride, setActiveMediaOverride] = useState(null);
  const activeMedia = activeMediaOverride || (radioStreamUrl
    ? { id: "blacqvibes-live", type: "radio", url: radioStreamUrl }
    : null);
  const [playbackState, setPlaybackState] = useState(
    RADIO_STREAM_URL ? "ready" : "unavailable"
  );
  const [volume, setVolume] = useState(0.75);
  const [nowPlaying, setNowPlaying] = useState(null);
  const [radioMetadata, setRadioMetadata] = useState(null);

  const currentPlaybackState = activeMedia
    ? (playbackState === "unavailable" ? "ready" : playbackState)
    : "unavailable";
  const isMediaPlaying = currentPlaybackState === "playing";
  const isPlaying = isMediaPlaying && activeMedia?.type === "radio";
  const isConnecting = currentPlaybackState === "connecting";
  const status =
    mediaStatus[activeMedia?.type]?.[currentPlaybackState] ||
    playbackStatus[currentPlaybackState];

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  useEffect(() => {
    const nowPlayingUrl = getNowPlayingUrl(radioStreamUrl);
    if (!nowPlayingUrl) return undefined;

    let cancelled = false;
    let controller = null;

    async function fetchNowPlaying() {
      controller?.abort();
      controller = new AbortController();
      try {
        const response = await fetch(nowPlayingUrl, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = await response.json();
        const mapped = mapAzuraCastNowPlaying(payload, radioStreamUrl);
        if (!mapped || cancelled) return;
        setRadioMetadata({
          history: mapped.history,
          isLive: mapped.isLive,
          isOnline: mapped.isOnline,
          listeners: mapped.listeners,
          playlist: mapped.playlist,
          presenter: mapped.presenter,
        });
        if (!activeMediaOverride) {
          setNowPlaying({
            title: mapped.title,
            artist: mapped.artist,
            artworkUrl: mapped.artworkUrl,
          });
        }
      } catch {
        // Keep the last good metadata; the next poll retries automatically.
      }
    }

    fetchNowPlaying();
    const intervalId = setInterval(fetchNowPlaying, NOW_PLAYING_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      controller?.abort();
      clearInterval(intervalId);
    };
  }, [activeMediaOverride, radioStreamUrl]);

  async function playMedia(media) {
    const audio = audioRef.current;
    const url = typeof media?.url === "string" ? media.url.trim() : "";
    if (!audio || !media?.id || !media?.type || !url || isConnecting) return;

    if (
      isMediaPlaying &&
      activeMedia?.type === media.type &&
      activeMedia?.id === media.id
    ) {
      audio.pause();
      return;
    }

    const nextMedia = { ...media, url };
    setActiveMediaOverride(nextMedia.type === "radio" ? null : nextMedia);
    if (nextMedia.type !== "radio") {
      setNowPlaying({
        title: nextMedia.title || null,
        artist: nextMedia.artist || null,
        artworkUrl: nextMedia.artworkUrl || null,
      });
    }
    setPlaybackState("connecting");
    if (audio.getAttribute("src") !== url) {
      audio.setAttribute("src", url);
      audio.load();
    }

    try {
      await audio.play();
    } catch {
      setPlaybackState((state) => (state === "offline" ? state : "error"));
    }
  }

  async function togglePlayback() {
    if (!radioStreamUrl) return;

    await playMedia({
      id: "blacqvibes-live",
      type: "radio",
      url: radioStreamUrl,
    });
  }

  async function toggleMediaPlayback() {
    const audio = audioRef.current;
    if (!audio || isConnecting) return;

    if (isMediaPlaying) {
      audio.pause();
      return;
    }

    if (activeMedia) {
      await playMedia(activeMedia);
    }
  }

  function handlePause() {
    setPlaybackState((state) =>
      ["connecting", "error", "offline", "unavailable"].includes(state)
        ? state
        : "paused"
    );
  }

  return (
    <RadioPlayerContext.Provider
      value={{
        activeMedia,
        hasPlayableMedia: Boolean(activeMedia?.url),
        hasStream: Boolean(radioStreamUrl),
        isConnecting,
        isMediaPlaying,
        isPlaying,
        mediaType: activeMedia?.type || "radio",
        nowPlaying,
        playMedia,
        playbackState: currentPlaybackState,
        radioMetadata,
        setNowPlaying,
        setVolume,
        status,
        toggleMediaPlayback,
        togglePlayback,
        volume,
      }}
    >
      <audio
        aria-hidden="true"
        className="visually-hidden"
        onCanPlay={() =>
          setPlaybackState((state) =>
            state === "connecting" ? "ready" : state
          )
        }
        onError={() => setPlaybackState("offline")}
        onPause={handlePause}
        onPlaying={() => setPlaybackState("playing")}
        onWaiting={() => setPlaybackState("connecting")}
        preload="none"
        ref={audioRef}
        src={activeMedia?.url || undefined}
        tabIndex={-1}
      />
      {children}
    </RadioPlayerContext.Provider>
  );
}
