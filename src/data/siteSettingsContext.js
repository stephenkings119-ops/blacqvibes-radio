import { createContext, useContext } from "react";

export const SiteSettingsContext = createContext(null);

export function useSiteSettings() {
  const settings = useContext(SiteSettingsContext);
  if (!settings) throw new Error("useSiteSettings must be used inside SiteSettingsProvider.");
  return settings;
}
