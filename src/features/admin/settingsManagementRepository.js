import { getSupabaseClient } from "../../lib/supabaseClient.js";
import { mapSocialLinksToFields, mapWebsiteSettingsForEditor, normalizeSocialLinksForEditor } from "../../data/siteSettingsMapping.js";
import { buildSocialLinks, validateRadioStreamUrl, validateWebsiteSettings } from "./settingsValidation.js";

export async function loadSettings({ client = getSupabaseClient(), fallbackStreamUrl = "" } = {}) {
  const [websiteResult, radioResult] = await Promise.all([
    client.from("website_settings").select("singleton,contact_email,whatsapp_phone,whatsapp_url,social_links,station_description,updated_at").eq("singleton", true).maybeSingle(),
    client.from("radio_settings").select("singleton,stream_url,updated_at").eq("singleton", true).maybeSingle(),
  ]);
  if (websiteResult.error) throw websiteResult.error;
  if (radioResult.error) throw radioResult.error;
  const website = mapWebsiteSettingsForEditor(websiteResult.data);
  return {
    website: {
      ...website,
      ...mapSocialLinksToFields(website.social_links),
      socialAccounts: normalizeSocialLinksForEditor(website.social_links),
    },
    existingSocialLinks: website.social_links,
    radioStreamUrl: radioResult.data
      ? (typeof radioResult.data.stream_url === "string" ? radioResult.data.stream_url : "")
      : fallbackStreamUrl,
    websiteUpdatedAt: websiteResult.data?.updated_at || null,
    radioUpdatedAt: radioResult.data?.updated_at || null,
  };
}

export async function saveWebsiteSettings(values, existingSocialLinks = [], { client = getSupabaseClient() } = {}) {
  const errors = validateWebsiteSettings(values);
  if (Object.keys(errors).length) throw Object.assign(new Error(Object.values(errors)[0]), { validationErrors: errors });
  const payload = {
    singleton: true,
    station_description: String(values.station_description || "").trim() || null,
    contact_email: String(values.contact_email || "").trim() || null,
    whatsapp_phone: String(values.whatsapp_phone || "").trim() || null,
    whatsapp_url: String(values.whatsapp_url || "").trim() || null,
    social_links: buildSocialLinks(values, existingSocialLinks),
  };
  const { data, error } = await client.from("website_settings")
    .upsert(payload, { onConflict: "singleton" })
    .select("singleton,contact_email,whatsapp_phone,whatsapp_url,social_links,station_description,updated_at")
    .single();
  if (error) throw error;
  return data;
}

export async function saveRadioSettings(value, { client = getSupabaseClient() } = {}) {
  const validationError = validateRadioStreamUrl(value);
  if (validationError) throw Object.assign(new Error(validationError), { validationError });
  const payload = { singleton: true, stream_url: String(value || "").trim() || null };
  const { data, error } = await client.from("radio_settings")
    .upsert(payload, { onConflict: "singleton" })
    .select("singleton,stream_url,updated_at")
    .single();
  if (error) throw error;
  return data;
}
