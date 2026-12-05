import { RADIO_STREAM_URL } from "../config/radio";
import { getPublicSupabaseClient } from "../lib/supabaseClient";
import { mapPublicSiteSettings } from "./siteSettingsMapping.js";

export async function getPublicSiteSettings({ client = getPublicSupabaseClient(), fallbackStreamUrl = RADIO_STREAM_URL } = {}) {
  const [websiteResult, radioResult] = await Promise.all([
    client.from("website_settings").select("singleton,contact_email,whatsapp_phone,whatsapp_url,social_links,station_description").eq("singleton", true).maybeSingle(),
    client.from("radio_settings").select("singleton,stream_url").eq("singleton", true).maybeSingle(),
  ]);
  if (websiteResult.error) throw websiteResult.error;
  if (radioResult.error) throw radioResult.error;
  return mapPublicSiteSettings(websiteResult.data, radioResult.data, fallbackStreamUrl);
}
