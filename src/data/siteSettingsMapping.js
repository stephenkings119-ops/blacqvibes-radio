import { siteConfig } from "../config/site.js";

export function mapPublicSiteSettings(websiteRow, radioRow, fallbackStreamUrl = "") {
  const websiteExists = Boolean(websiteRow);
  const defaults = siteConfig;
  const description = websiteExists
    ? (typeof websiteRow.station_description === "string" ? websiteRow.station_description : "")
    : defaults.station.description;
  const email = websiteExists
    ? (typeof websiteRow.contact_email === "string" ? websiteRow.contact_email.trim() : "")
    : defaults.contact.email.label;
  const safeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
  const whatsappPhone = websiteExists
    ? (typeof websiteRow.whatsapp_phone === "string" ? websiteRow.whatsapp_phone.trim() : "")
    : defaults.contact.whatsapp.label;
  const whatsappUrl = websiteExists
    ? safeHttpsUrl(websiteRow.whatsapp_url)
    : defaults.contact.whatsapp.href;
  const socialLinks = websiteExists
    ? sanitizeSocialLinks(websiteRow.social_links)
    : defaults.socialLinks.map((link) => ({ ...link }));

  return {
    ...defaults,
    station: { ...defaults.station, description },
    contact: {
      ...defaults.contact,
      email: { label: safeEmail, href: safeEmail ? `mailto:${safeEmail}` : "" },
      whatsapp: { label: whatsappPhone, href: whatsappUrl },
    },
    socialLinks,
    radioStreamUrl: radioRow
      ? safeStreamUrl(radioRow.stream_url)
      : safeStreamUrl(fallbackStreamUrl),
  };
}

export function mapWebsiteSettingsForEditor(row) {
  if (!row) {
    const defaults = mapPublicSiteSettings(null, null);
    return {
      station_description: defaults.station.description,
      contact_email: defaults.contact.email.label,
      whatsapp_phone: defaults.contact.whatsapp.label,
      whatsapp_url: defaults.contact.whatsapp.href,
      social_links: defaults.socialLinks.map((link) => ({ ...link })),
    };
  }
  return {
    station_description: typeof row.station_description === "string" ? row.station_description : "",
    contact_email: typeof row.contact_email === "string" ? row.contact_email : "",
    whatsapp_phone: typeof row.whatsapp_phone === "string" ? row.whatsapp_phone : "",
    whatsapp_url: typeof row.whatsapp_url === "string" ? row.whatsapp_url : "",
    social_links: Array.isArray(row.social_links) ? row.social_links : [],
  };
}

export function mapSocialLinksToFields(socialLinks) {
  const fields = { instagram: "", facebook: "", youtube: "" };
  for (const link of Array.isArray(socialLinks) ? socialLinks : []) {
    const key = String(link?.label || "").toLowerCase();
    if (key.includes("instagram")) fields.instagram = typeof link.href === "string" ? link.href : "";
    else if (key.includes("facebook")) fields.facebook = typeof link.href === "string" ? link.href : "";
    else if (key.includes("youtube")) fields.youtube = typeof link.href === "string" ? link.href : "";
  }
  return fields;
}

export function safeStreamUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    return url.href;
  } catch {
    return "";
  }
}

export function safeHttpsUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return url.href;
  } catch {
    return "";
  }
}

function sanitizeSocialLinks(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((link) =>
    link && typeof link.label === "string" && link.label.trim() && safeHttpsUrl(link.href),
  ).map((link) => ({ label: link.label.trim(), href: safeHttpsUrl(link.href) }));
}
