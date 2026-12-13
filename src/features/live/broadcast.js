const DAY_NAME_TO_ISO = {
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
  sunday: 7,
};

export function normalizePlaylistKey(value) {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseTimeToMinutes(value) {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function getZonedParts(date, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      minute: "2-digit",
      timeZone,
      weekday: "short",
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    const isoDayByWeekday = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
    const isoDay = isoDayByWeekday[values.weekday];
    const hour = Number(values.hour) % 24;
    const minute = Number(values.minute);
    if (!isoDay || !Number.isFinite(hour) || !Number.isFinite(minute)) return null;
    return { isoDay, minutes: hour * 60 + minute };
  } catch {
    return null;
  }
}

function scheduleDayNumber(day) {
  if (Number.isInteger(day) && day >= 1 && day <= 7) return day;
  if (typeof day === "string") return DAY_NAME_TO_ISO[day.trim().toLowerCase()] ?? null;
  return null;
}

export function isScheduleActiveAt(schedule, date, fallbackTimeZone = "Africa/Nairobi") {
  if (!schedule || !(date instanceof Date)) return false;
  const timeZone = (typeof schedule.timezone === "string" && schedule.timezone.trim())
    || fallbackTimeZone;
  const parts = getZonedParts(date, timeZone);
  if (!parts) return false;

  const days = (Array.isArray(schedule.days) ? schedule.days : [])
    .map(scheduleDayNumber)
    .filter(Boolean);
  if (!days.length) return false;

  const start = parseTimeToMinutes(schedule.startTime);
  if (start === null) return false;
  const end = schedule.endTime ? parseTimeToMinutes(schedule.endTime) : 1440;
  if (end === null || end === start) return false;

  const previousDay = parts.isoDay === 1 ? 7 : parts.isoDay - 1;
  if (end > start) {
    return days.includes(parts.isoDay) && parts.minutes >= start && parts.minutes < end;
  }
  return (days.includes(parts.isoDay) && parts.minutes >= start)
    || (days.includes(previousDay) && parts.minutes < end);
}

export function findScheduledShow(shows, date = new Date(), fallbackTimeZone = "Africa/Nairobi") {
  if (!Array.isArray(shows)) return null;
  for (const show of shows) {
    if (!show || typeof show !== "object") continue;
    for (const schedule of show.schedules || []) {
      if (isScheduleActiveAt(schedule, date, fallbackTimeZone)) {
        return { show, schedule };
      }
    }
  }
  return null;
}

const GENERIC_SONG_TITLES = new Set(["", "live broadcast", "live streamer", "streamer"]);

function isMeaningfulSong(song, presenterName) {
  if (!song || (!song.title && !song.artist)) return false;
  const title = (song.title || "").trim().toLowerCase();
  const artist = (song.artist || "").trim().toLowerCase();
  const presenter = (presenterName || "").trim().toLowerCase();
  if (!artist && GENERIC_SONG_TITLES.has(title)) return false;
  if (presenter && title === presenter && (!artist || artist === presenter)) return false;
  return true;
}

function programmeFromShow(show) {
  if (!show) return null;
  return {
    title: typeof show.title === "string" && show.title.trim() ? show.title : null,
    description: typeof show.description === "string" && show.description.trim() ? show.description : null,
    artworkUrl: typeof show.artworkUrl === "string" && show.artworkUrl ? show.artworkUrl : null,
    slug: typeof show.slug === "string" ? show.slug : null,
  };
}

export function resolveBroadcast(mapped, shows = [], now = new Date()) {
  const fallback = {
    mode: "music",
    playlist: mapped?.playlist || null,
    presenter: null,
    programme: null,
    song: null,
    source: "autodj",
  };
  if (!mapped || typeof mapped !== "object") return fallback;

  const stationTimeZone = mapped.stationTimezone || "Africa/Nairobi";
  const song = (mapped.title || mapped.artist)
    ? { title: mapped.title || null, artist: mapped.artist || null, artworkUrl: mapped.artworkUrl || null }
    : null;
  const liveVerified = mapped.isLive === true
    || Boolean(mapped.presenter)
    || mapped.playlistSource === "streamer";

  const playlistKey = normalizePlaylistKey(mapped.playlist);
  const scheduleShows = Array.isArray(shows) ? shows : [];
  const scheduled = findScheduledShow(scheduleShows, now, stationTimeZone);
  const playlistMatch = playlistKey
    ? scheduleShows.find((show) => {
        if (!show || typeof show !== "object") return false;
        const association = normalizePlaylistKey(show.azuracastPlaylist);
        if (association) return association === playlistKey;
        const slug = normalizePlaylistKey(show.slug);
        if (slug) return slug === playlistKey;
        return normalizePlaylistKey(show.title) === playlistKey;
      }) || null
    : null;

  if (liveVerified) {
    const presenterKey = (mapped.presenter || "").trim().toLowerCase();
    const presenterMatch = presenterKey
      ? scheduleShows.find((show) => (
          typeof show?.presenterName === "string"
          && show.presenterName.trim().toLowerCase() === presenterKey
        )) || null
      : null;
    const show = presenterMatch || playlistMatch || scheduled?.show || null;
    return {
      mode: "live",
      playlist: mapped.playlist || null,
      presenter: mapped.presenter || show?.presenterName || null,
      programme: programmeFromShow(show),
      song: isMeaningfulSong(song, mapped.presenter) ? song : null,
      source: "live-streamer",
    };
  }

  const hasExplicitPlaylist = Boolean(playlistMatch && normalizePlaylistKey(playlistMatch.azuracastPlaylist));
  const recordedShow = playlistMatch && playlistMatch.broadcastType !== "live" && (
    hasExplicitPlaylist
    || playlistMatch.broadcastType === "pre-recorded"
    || scheduled?.show?.id === playlistMatch.id
  ) ? playlistMatch : null;

  if (recordedShow) {
    return {
      mode: "recorded",
      playlist: mapped.playlist || null,
      presenter: recordedShow.presenterName || null,
      programme: programmeFromShow(recordedShow),
      song: isMeaningfulSong(song, recordedShow.title) ? song : null,
      source: "playlist",
    };
  }

  return { ...fallback, playlist: mapped.playlist || null, song };
}
