import { useEffect, useRef, useState } from "react";
import { RADIO_STREAM_URL } from "../../config/radio";
import { useSiteSettings } from "../../data/siteSettingsContext.js";
import { getBroadcastShowDirectory } from "../../data/contentRepository";
import RadioPlayerContext from "./radioPlayerContext";
import { getNowPlayingUrl, mapAzuraCastNowPlaying } from "./nowPlaying";
import { resolveBroadcast } from "./broadcast";
import { ensureSharedGraph } from "./visualizerGraph";

const NOW_PLAYING_POLL_INTERVAL_MS = 15000;
const SCHEDULE_REFRESH_MS = 5 * 60 * 1000;

const playbackStatus = {
  unavailable: { label: "STREAM UNAVAILABLE", badge: "unavailable" },
  ready: { label: "READY TO LISTEN", badge: "ready" },
  connecting: { label: "CONNECTING", badge: "connecting" },
  playing: { label: "LISTENING LIVE", badge: "live" },
  muted: { label: "MUTED", badge: "muted" },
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
  const [isMuted, setIsMuted] = useState(false);
  const [nowPlaying, setNowPlaying] = useState(null);
  const [radioMetadata, setRadioMetadata] = useState(null);
  const scheduleShowsRef = useRef([]);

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
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onVolumeChange = () => {
      if (audio.muted !== isMuted) setIsMuted(audio.muted);
    };
    audio.addEventListener("volumechange", onVolumeChange);
    return () => audio.removeEventListener("volumechange", onVolumeChange);
  }, [isMuted]);

  useEffect(() => {
    let cancelled = false;

    async function loadShows() {
      try {
        const shows = await getBroadcastShowDirectory();
        if (!cancelled) scheduleShowsRef.current = shows;
      } catch {
        // Keep the last good schedule data; AzuraCast metadata still applies.
      }
    }

    loadShows();
    const intervalId = setInterval(loadShows, SCHEDULE_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, []);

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
        const broadcast = resolveBroadcast(mapped, scheduleShowsRef.current);
        setRadioMetadata({
          broadcast,
          history: mapped.history,
          isLive: mapped.isLive,
          isOnline: mapped.isOnline,
          listeners: mapped.listeners,
          playlist: mapped.playlist,
          presenter: mapped.presenter,
          stationTimezone: mapped.stationTimezone,
        });
        if (!activeMediaOverride) {
          if (broadcast.mode === "music") {
            setNowPlaying({
              mode: "music",
              title: broadcast.song?.title || null,
              artist: broadcast.song?.artist || null,
              artworkUrl: broadcast.song?.artworkUrl || null,
            });
          } else {
            setNowPlaying({
              mode: broadcast.mode,
              title: broadcast.programme?.title || null,
              artist: broadcast.presenter,
              artworkUrl: broadcast.programme?.artworkUrl || broadcast.song?.artworkUrl || null,
              description: broadcast.programme?.description || null,
              presenter: broadcast.presenter,
              programmeArtworkUrl: broadcast.programme?.artworkUrl || null,
              programmeDescription: broadcast.programme?.description || null,
              programmeTitle: broadcast.programme?.title || null,
              songArtist: broadcast.song?.artist || null,
              songTitle: broadcast.song?.title || null,
            });
          }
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
      // Same media is already playing: mute/unmute instead of pausing.
      // The stream must never stop; muting only silences the listener.
      setIsMuted((prev) => {
        audio.muted = !prev;
        return !prev;
      });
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
    // Required before media loads so the Listen Live visualizer can analyse
    // the signal through Web Audio. Both the restricted stream proxy and
    // Supabase public storage serve Access-Control-Allow-Origin: *, and the
    // mode must stay consistent once the element is captured by Web Audio,
    // so it applies to radio and on-demand media alike.
    audio.crossOrigin = "anonymous";
    // Attach the shared Web Audio graph before playback starts: a
    // MediaElementSource created mid-playback captures silence in Chrome,
    // which would leave the Listen Live visualizer flat on first play.
    try {
      const graph = ensureSharedGraph(audio);
      graph?.context.resume?.().catch(() => {});
    } catch {
      // Playback continues without analysis if Web Audio is unavailable.
    }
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
    if (isMediaPlaying) {
      // Muting instead of pausing: the stream keeps playing silently.
      setIsMuted((prev) => {
        const audio = audioRef.current;
        if (audio) audio.muted = !prev;
        return !prev;
      });
      return;
    }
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
      // Muting instead of pausing: the stream keeps playing silently.
      setIsMuted((prev) => {
        audio.muted = !prev;
        return !prev;
      });
      return;
    }

    if (activeMedia) {
      await playMedia(activeMedia);
    }
  }

  function handleMute() {
    const audio = audioRef.current;
    if (!audio) return;
    // Muting never pauses the stream: it only silences the listener's output.
    setIsMuted((prev) => {
      audio.muted = !prev;
      return !prev;
    });
  }

  return (
    <RadioPlayerContext.Provider
      value={{
        activeMedia,
        audioRef,
        hasPlayableMedia: Boolean(activeMedia?.url),
        hasStream: Boolean(radioStreamUrl),
        isConnecting,
        isMediaPlaying,
        isMuted,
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
        toggleMute: () => handleMute(),
        togglePlayback,
        volume,
      }}
    >
      <audio
        aria-hidden="true"
        className="visually-hidden"
        crossOrigin="anonymous"
        onCanPlay={() =>
          setPlaybackState((state) =>
            state === "connecting" ? "ready" : state
          )
        }
        onError={() => setPlaybackState("offline")}
        onMute={handleMute}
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
