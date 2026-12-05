import { createClient } from "@supabase/supabase-js";

let supabase;
let publicSupabase;

export function getSupabaseClient() {
  if (supabase) return supabase;

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
  const supabasePublishableKey =
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

  const missingVariables = [
    !supabaseUrl && "VITE_SUPABASE_URL",
    !supabasePublishableKey && "VITE_SUPABASE_PUBLISHABLE_KEY",
  ].filter(Boolean);

  if (missingVariables.length > 0) {
    throw new Error(
      `Supabase is not configured. Set ${missingVariables.join(" and ")} in .env.local or your deployment environment. Do not use a service-role key in browser code.`,
    );
  }

  supabase = createClient(supabaseUrl, supabasePublishableKey);
  return supabase;
}

export function getPublicSupabaseClient() {
  if (publicSupabase) return publicSupabase;

  const authenticatedClient = getSupabaseClient();
  publicSupabase = createClient(
    authenticatedClient.supabaseUrl,
    authenticatedClient.supabaseKey,
    {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
        storageKey: "sb-public-content-auth",
      },
    },
  );
  return publicSupabase;
}
