const configuredStreamUrl = import.meta.env.VITE_RADIO_STREAM_URL;

export const RADIO_STREAM_URL =
  typeof configuredStreamUrl === "string" ? configuredStreamUrl.trim() : "";
