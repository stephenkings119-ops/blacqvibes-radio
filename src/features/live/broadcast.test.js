import test from "node:test";
import assert from "node:assert/strict";
import { findScheduledShow, isScheduleActiveAt, resolveBroadcast } from "./broadcast.js";
import { mapAzuraCastNowPlaying } from "./nowPlaying.js";

const STREAM_URL = "https://radio.example.test/listen/blacqvibes-radio/radio.mp3";

const saturdayDrive = {
  id: "show-1",
  title: "Saturday Drive",
  slug: "saturday-drive",
  description: "Weekend hits and requests.",
  presenterName: "DJ Test",
  artworkUrl: "https://example.test/drive.jpg",
  broadcastType: "pre-recorded",
  azuracastPlaylist: "Saturday Drive",
  schedules: [{ days: [6], startTime: "14:00", endTime: "16:00", timezone: "Africa/Nairobi" }],
};

const morningLive = {
  id: "show-2",
  title: "Morning Live",
  slug: "morning-live",
  description: "Wake up with us.",
  presenterName: "Mary",
  artworkUrl: null,
  broadcastType: "live",
  azuracastPlaylist: null,
  schedules: [{ days: [1, 2, 3, 4, 5], startTime: "06:00", endTime: "10:00", timezone: "Africa/Nairobi" }],
};

// Africa/Nairobi is UTC+3 year-round.
const saturdayAfternoonNairobi = new Date(Date.UTC(2026, 0, 3, 12, 0)); // Sat 15:00 EAT
const mondayMorningNairobi = new Date(Date.UTC(2026, 0, 5, 5, 0)); // Mon 08:00 EAT

function payload(overrides = {}) {
  return {
    station: { timezone: "Africa/Nairobi" },
    is_online: true,
    live: { is_live: false, streamer_name: "", broadcast_start: null },
    now_playing: {
      playlist: "dancehall",
      playlist_source: "songs",
      streamer: "",
      song: {
        title: "Beenie Man - Sim Simma",
        artist: "jeffree18",
        art: "http://localhost/api/station/blacqvibes-radio/art/abc-123.jpg",
      },
    },
    song_history: [],
    ...overrides,
  };
}

function mapped(overrides = {}) {
  return mapAzuraCastNowPlaying(payload(overrides), STREAM_URL);
}

test("normal AutoDJ music keeps the existing song behaviour", () => {
  const result = resolveBroadcast(mapped(), [saturdayDrive, morningLive], saturdayAfternoonNairobi);
  assert.equal(result.mode, "music");
  assert.equal(result.programme, null);
  assert.equal(result.song.title, "Beenie Man - Sim Simma");
  assert.equal(result.song.artist, "jeffree18");
  assert.equal(
    result.song.artworkUrl,
    "https://radio.example.test/api/station/blacqvibes-radio/art/abc-123.jpg",
  );
});

test("live presenter broadcasting a song shows the matched programme and the song", () => {
  const result = resolveBroadcast(mapped({
    live: { is_live: true, streamer_name: "Mary", broadcast_start: 1797000000 },
    now_playing: {
      playlist: "Live Broadcast",
      playlist_source: "streamer",
      streamer: "Mary",
      song: { title: "Song One", artist: "The Singer", art: "http://localhost/api/station/blacqvibes-radio/art/x-1.jpg" },
    },
  }), [morningLive], mondayMorningNairobi);

  assert.equal(result.mode, "live");
  assert.equal(result.source, "live-streamer");
  assert.equal(result.programme.title, "Morning Live");
  assert.equal(result.presenter, "Mary");
  assert.equal(result.song.title, "Song One");
});

test("live talk show without song metadata never presents a stale or placeholder song", () => {
  const talkPayload = mapped({
    live: { is_live: true, streamer_name: "DJ Test", broadcast_start: 1797000000 },
    now_playing: {
      playlist: "Live Broadcast",
      playlist_source: "streamer",
      streamer: "DJ Test",
      song: { title: "DJ Test", artist: "", art: "" },
    },
  });
  assert.notEqual(talkPayload, null);

  const result = resolveBroadcast(talkPayload, [saturdayDrive], saturdayAfternoonNairobi);
  assert.equal(result.mode, "live");
  assert.equal(result.programme.title, "Saturday Drive");
  assert.equal(result.presenter, "DJ Test");
  assert.equal(result.song, null);
});

test("playlist_source streamer alone verifies a live broadcast", () => {
  const result = resolveBroadcast(mapped({
    now_playing: {
      playlist: "dancehall",
      playlist_source: "streamer",
      streamer: "Mary",
      song: { title: "Song One", artist: "The Singer", art: "" },
    },
  }), [morningLive], mondayMorningNairobi);
  assert.equal(result.mode, "live");
});

test("pre-recorded programme via an explicitly associated AzuraCast playlist", () => {
  const result = resolveBroadcast(mapped({
    now_playing: {
      playlist: "saturday drive",
      playlist_source: "songs",
      streamer: "",
      song: { title: "Saturday Drive - Episode 12", artist: "", art: "" },
    },
  }), [saturdayDrive], saturdayAfternoonNairobi);

  assert.equal(result.mode, "recorded");
  assert.equal(result.source, "playlist");
  assert.equal(result.programme.title, "Saturday Drive");
  assert.equal(result.programme.artworkUrl, "https://example.test/drive.jpg");
  assert.equal(result.song.title, "Saturday Drive - Episode 12");
});

test("pre-recorded programme via slug-matched scheduled playlist", () => {
  const unassociated = { ...saturdayDrive, azuracastPlaylist: null, broadcastType: null };
  const result = resolveBroadcast(mapped({
    now_playing: {
      playlist: "Saturday Drive",
      playlist_source: "songs",
      streamer: "",
      song: { title: "Episode 3", artist: "DJ Test", art: "" },
    },
  }), [unassociated], saturdayAfternoonNairobi);
  assert.equal(result.mode, "recorded");
});

test("uncertain playlist matches fall back to verified AutoDJ song information", () => {
  const unassociated = { ...saturdayDrive, azuracastPlaylist: null, broadcastType: null };
  const result = resolveBroadcast(mapped({
    now_playing: {
      playlist: "Saturday Drive",
      playlist_source: "songs",
      streamer: "",
      song: { title: "Some Track", artist: "Some Artist", art: "" },
    },
  }), [unassociated], mondayMorningNairobi);
  assert.equal(result.mode, "music");
  assert.equal(result.programme, null);
});

test("a schedule alone never marks a programme live or recorded", () => {
  const result = resolveBroadcast(mapped(), [morningLive], mondayMorningNairobi);
  assert.equal(result.mode, "music");
  assert.equal(result.programme, null);
});

test("schedules crossing midnight resolve in the station timezone", () => {
  const nightShow = {
    id: "show-night",
    title: "Night Owls",
    slug: "night-owls",
    schedules: [{ days: [2], startTime: "22:00", endTime: "02:00", timezone: "Africa/Nairobi" }],
  };
  const tuesdayLate = new Date(Date.UTC(2026, 0, 6, 20, 0)); // Tue 23:00 +03
  const wednesdayEarly = new Date(Date.UTC(2026, 0, 6, 22, 0)); // Wed 01:00 +03
  const wednesdayAfter = new Date(Date.UTC(2026, 0, 7, 0, 0)); // Wed 03:00 +03

  assert.equal(isScheduleActiveAt(nightShow.schedules[0], tuesdayLate), true);
  assert.equal(isScheduleActiveAt(nightShow.schedules[0], wednesdayEarly), true);
  assert.equal(isScheduleActiveAt(nightShow.schedules[0], wednesdayAfter), false);
  assert.equal(findScheduledShow([nightShow], wednesdayEarly)?.show.title, "Night Owls");
  assert.equal(findScheduledShow([nightShow], wednesdayAfter), null);
});

test("missing artwork stays null for the UI placeholder instead of inventing art", () => {
  const result = resolveBroadcast(mapped({
    live: { is_live: true, streamer_name: "Mary", broadcast_start: null },
    now_playing: {
      playlist: "Live Broadcast",
      playlist_source: "streamer",
      streamer: "Mary",
      song: { title: "Song One", artist: "The Singer", art: "" },
    },
  }), [morningLive], mondayMorningNairobi);
  assert.equal(result.mode, "live");
  assert.equal(result.programme.artworkUrl, null);
  assert.equal(result.song.artworkUrl, null);
});

test("unavailable or malformed metadata resolves safely to empty music state", () => {
  assert.equal(mapAzuraCastNowPlaying(null, STREAM_URL), null);
  assert.equal(mapAzuraCastNowPlaying({}, STREAM_URL), null);
  const result = resolveBroadcast(null, [saturdayDrive], saturdayAfternoonNairobi);
  assert.equal(result.mode, "music");
  assert.equal(result.song, null);
  assert.equal(result.programme, null);
});
