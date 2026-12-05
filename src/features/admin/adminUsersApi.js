import { getSupabaseClient } from "../../lib/supabaseClient";

async function request(path, { method = "GET", body } = {}) {
  const { data, error: sessionError } = await getSupabaseClient().auth.getSession();
  if (sessionError) throw sessionError;
  const token = data.session?.access_token;
  if (!token) throw new Error("Your administrator session has expired. Sign in again.");
  const base = import.meta.env.VITE_MEDIA_API_URL?.trim() || (import.meta.env.DEV ? "http://127.0.0.1:4010" : "");
  if (!base) throw new Error("Admin management service is not configured for this deployment.");
  const response = await fetch(`${base.replace(/\/+$/, "")}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "The administrator request could not be completed.");
  return result;
}

export const listAdminUsers = () => request("/v1/admin-users");
export const inviteAdminUser = (body) => request("/v1/admin-users/invitations", { method: "POST", body });
export const updateAdminProfile = (userId, body) => request(`/v1/admin-users/${encodeURIComponent(userId)}`, { method: "PATCH", body });
export const grantAdminPermission = (userId, body) => request(`/v1/admin-users/${encodeURIComponent(userId)}/permissions`, { method: "POST", body });
export const revokeAdminPermission = (userId, body) => request(`/v1/admin-users/${encodeURIComponent(userId)}/permissions`, { method: "DELETE", body });
