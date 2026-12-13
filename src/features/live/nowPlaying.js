const HISTORY_LIMIT = 5;
const ARTWORK_PATH_PATTERN = /^\/api\/station\/([A-Za-z0-9_-]+)\/art\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)$/;

function cleanText(value, maxLength = 300) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

export function getStationShortcode(streamUrl) {
  try {
    const { pathname } = new URL(streamUrl);
    const parts = pathname.split("/").filter(Boolean);
    if (parts[0] === "listen" && parts[1]) {
      return parts[1];
    }
  } catch {
    return null;
  }
  return null;
}

export function getNowPlayingUrl(streamUrl) {
  try {
    const url = new URL(streamUrl);
    const shortcode = getStationShortcode(streamUrl);
    if (!["http:", "https:"].includes(url.protocol) || !shortcode) {
      return null;
    }
    return `${url.origin}/api/nowplaying/${encodeURIComponent(shortcode)}`;
  } catch {
    return null;
  }
}

export function resolveArtworkUrl(artwork, streamUrl) {
  const value = cleanText(artwork, 2048);
  if (!value) return null;
  try {
    const parsed = new URL(value);
    const artworkMatch = parsed.pathname.match(ARTWORK_PATH_PATTERN);
    if (artworkMatch) {
      const streamOrigin = new URL(streamUrl).origin;
      const shortcode = getStationShortcode(streamUrl);
      if (shortcode && artworkMatch[1] !== shortcode) {
        return null;
      }
      return `${streamOrigin}${parsed.pathname}`;
    }
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

function mapSong(song) {
  if (!song || typeof song !== "object") return null;
  const title = cleanText(song.title) || cleanText(song.text);
  const artist = cleanText(song.artist);
  if (!title && !artist) return null;
  return { title: title || null, artist: artist || null };
}

export function mapAzuraCastNowPlaying(payload, streamUrl) {
  if (!payload || typeof payload !== "object" || !payload.now_playing || typeof payload.now_playing !== "object") {
    return null;
  }

  const currentSong = mapSong(payload.now_playing.song);

  const history = (Array.isArray(payload.song_history) ? payload.song_history : [])
    .slice(0, HISTORY_LIMIT)
    .map((entry) => {
      const song = mapSong(entry?.song);
      if (!song) return null;
      const playedAtSeconds = Number(entry?.played_at);
      return {
        ...song,
        playedAt: Number.isFinite(playedAtSeconds) && playedAtSeconds > 0 ? playedAtSeconds * 1000 : null,
      };
    })
    .filter(Boolean);

  const listeners = payload.listeners?.total;
  const presenter = cleanText(payload.live?.streamer_name, 160) || cleanText(payload.now_playing.streamer, 160);
  const broadcastStart = Number(payload.live?.broadcast_start);

  return {
    title: currentSong?.title || null,
    artist: currentSong?.artist || null,
    artworkUrl: resolveArtworkUrl(payload.now_playing.song?.art, streamUrl),
    presenter: presenter || null,
    isLive: payload.live?.is_live === true,
    isOnline: payload.is_online === true,
    listeners: Number.isSafeInteger(listeners) && listeners >= 0 ? listeners : null,
    playlist: cleanText(payload.now_playing.playlist, 120) || null,
    playlistSource: cleanText(payload.now_playing.playlist_source, 80) || null,
    broadcastStart: Number.isFinite(broadcastStart) && broadcastStart > 0 ? broadcastStart * 1000 : null,
    stationTimezone: cleanText(payload.station?.timezone, 80) || null,
    history,
  };
}
