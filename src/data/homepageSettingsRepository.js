import { getPublicSupabaseClient } from "../lib/supabaseClient.js";
import { mapHomepageSettings } from "./homepageSettingsMapping.js";

export {
  DEFAULT_HOMEPAGE_SECTIONS,
  HOMEPAGE_SECTION_KEYS,
  mapHomepageSettings,
  normalizeHomepageSections,
  safeHomepageDestination,
  safeInternalDestination,
} from "./homepageSettingsMapping.js";

export async function getHomepageSettings({ client = getPublicSupabaseClient() } = {}) {
  const defaults = mapHomepageSettings(null);
  if (!client) return defaults;
  try {
    const { data, error } = await client
      .from("homepage_settings")
      .select(
        `hero_headline,hero_description,hero_primary_label,hero_primary_destination,
         hero_secondary_label,hero_secondary_destination,sections,
         hero_image:media_assets!homepage_settings_hero_image_asset_id_fkey(
           id,bucket_id,object_path,media_kind,alt_text,status
         )`,
      )
      .eq("singleton", true)
      .maybeSingle();
    if (error) throw error;
    const asset = data?.hero_image;
    const heroImageUrl =
      asset &&
      asset.status === "published" &&
      asset.media_kind === "image" &&
      asset.bucket_id === "published-images" &&
      asset.object_path
        ? client.storage.from(asset.bucket_id).getPublicUrl(asset.object_path).data
            ?.publicUrl ?? null
        : null;
    return mapHomepageSettings(data, heroImageUrl, asset?.alt_text || "");
  } catch {
    return defaults;
  }
}
