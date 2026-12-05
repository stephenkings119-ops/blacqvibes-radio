export function formatShowSchedule(schedule) {
  if (!schedule || !Array.isArray(schedule.days) || !schedule.days.length) {
    return "Schedule to be announced";
  }

  if (!schedule.startTime) {
    return "Schedule to be announced";
  }

  const timeRange = schedule.endTime
    ? `${schedule.startTime}–${schedule.endTime}`
    : schedule.startTime;
  const timezone = schedule.timezone ? ` ${schedule.timezone}` : "";

  return `${schedule.days.join(", ")} · ${timeRange}${timezone}`;
}

export function formatContentDate(value, fallback = "Date to be announced") {
  if (!value) return fallback;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;

  return new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    timeZone: "Africa/Nairobi",
    year: "numeric",
  }).format(date);
}

export function formatContentDuration(value) {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : "Duration unavailable";
}

export function getContentAudioUrl(item) {
  return typeof item?.audioUrl === "string" ? item.audioUrl.trim() : "";
}
