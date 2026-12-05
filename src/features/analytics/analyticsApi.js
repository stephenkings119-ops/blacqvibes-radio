import { getSupabaseClient } from "../../lib/supabaseClient";

let lastTrackedPath = null;

function mediaApiBase() {
  return import.meta.env.VITE_MEDIA_API_URL?.trim() ||
    (import.meta.env.DEV ? "http://127.0.0.1:4010" : "");
}

function newUuid() {
  return globalThis.crypto?.randomUUID?.() || "";
}

function getTabSessionId() {
  try {
    const key = "blacqvibes-analytics-session";
    const existing = window.sessionStorage.getItem(key);
    if (existing) return existing;
    const created = newUuid();
    if (created) window.sessionStorage.setItem(key, created);
    return created;
  } catch {
    return "";
  }
}

export async function trackPageView(pagePath) {
  const base = mediaApiBase();
  const sessionId = getTabSessionId();
  const eventId = newUuid();
  if (!base || !sessionId || !eventId || typeof pagePath !== "string") return;
  const normalizedPath = pagePath.split(/[?#]/, 1)[0].slice(0, 200) || "/";
  if (lastTrackedPath === normalizedPath) return;
  lastTrackedPath = normalizedPath;
  try {
    await fetch(`${base.replace(/\/+$/, "")}/v1/analytics/page-views`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId, sessionId, pagePath: normalizedPath }),
      keepalive: true,
    });
  } catch {
    // Public navigation should not be affected when optional analytics is offline.
  }
}

export async function getAdminAnalytics(range = "30d") {
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error("Your administrator session has expired. Sign in again.");
  const base = mediaApiBase();
  if (!base) throw new Error("The analytics service is not configured for this deployment.");
  const response = await fetch(
    `${base.replace(/\/+$/, "")}/v1/analytics?range=${encodeURIComponent(range)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Analytics could not be loaded.");
  return result;
}

export async function getAdminRadioAnalytics(range = "30d") {
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error("Your administrator session has expired. Sign in again.");
  const base = mediaApiBase();
  if (!base) throw new Error("The analytics service is not configured for this deployment.");
  const response = await fetch(`${base.replace(/\/+$/, "")}/v1/analytics/radio?range=${encodeURIComponent(range)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Radio analytics could not be loaded.");
  return result.radio;
}
