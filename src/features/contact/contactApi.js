import { getSupabaseClient } from "../../lib/supabaseClient";

function serviceUrl(path) {
  const configured = import.meta.env.VITE_MEDIA_API_URL?.trim();
  const base = configured || (import.meta.env.DEV ? "http://127.0.0.1:4010" : "");
  if (!base) throw new Error("Contact messaging is not configured. Please use the station email link instead.");
  return `${base.replace(/\/+$/, "")}${path}`;
}

async function readResponse(response) {
  let body;
  try { body = await response.json(); } catch { body = null; }
  if (!response.ok) {
    throw new Error(typeof body?.error === "string" ? body.error : "The request could not be completed. Please try again.");
  }
  return body;
}

export async function submitContactMessage(values, idempotencyKey) {
  const response = await fetch(serviceUrl("/v1/contact-messages"), {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(values),
  });
  return readResponse(response);
}

async function authenticatedRequest(path, options = {}) {
  const { data, error } = await getSupabaseClient().auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error("Your administrator session has expired. Sign in again.");
  const response = await fetch(serviceUrl(path), {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  return readResponse(response);
}

export function listContactMessages({ page, pageSize, search, status }) {
  const params = new URLSearchParams({ page, pageSize, search, status });
  return authenticatedRequest(`/v1/contact-messages?${params}`);
}

export function updateContactMessageStatus(id, status) {
  return authenticatedRequest(`/v1/contact-messages/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}
