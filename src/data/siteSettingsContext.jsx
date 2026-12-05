import { useEffect, useState } from "react";
import { RADIO_STREAM_URL } from "../config/radio";
import { mapPublicSiteSettings } from "./siteSettingsMapping.js";
import { getPublicSiteSettings } from "./siteSettingsRepository.js";
import { SiteSettingsContext } from "./siteSettingsContext.js";

export function SiteSettingsProvider({ children }) {
  const [settings, setSettings] = useState(() => mapPublicSiteSettings(null, null, RADIO_STREAM_URL));

  useEffect(() => {
    let active = true;
    getPublicSiteSettings().then((result) => {
      if (active) setSettings(result);
    }).catch(() => {
      // Public settings fall back to the reviewed local defaults when unavailable.
    });
    return () => { active = false; };
  }, []);

  return <SiteSettingsContext.Provider value={settings}>{children}</SiteSettingsContext.Provider>;
}
