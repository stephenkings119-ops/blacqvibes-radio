import { siteConfig } from "../config/site.js";

export const SOCIAL_PLATFORMS = [
  { id: "facebook", label: "Facebook" },
  { id: "instagram", label: "Instagram" },
  { id: "youtube", label: "YouTube" },
  { id: "tiktok", label: "TikTok" },
  { id: "x", label: "X (Twitter)" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "telegram", label: "Telegram" },
  { id: "soundcloud", label: "SoundCloud" },
  { id: "spotify", label: "Spotify" },
  { id: "custom", label: "Custom" },
];

const SOCIAL_PLATFORM_IDS = new Set(SOCIAL_PLATFORMS.map((platform) => platform.id));

const SOCIAL_DOMAIN_PLATFORMS = [
  ["facebook.com", "facebook"],
  ["fb.com", "facebook"],
  ["fb.watch", "facebook"],
  ["instagram.com", "instagram"],
  ["youtube.com", "youtube"],
  ["youtu.be", "youtube"],
  ["tiktok.com", "tiktok"],
  ["x.com", "x"],
  ["twitter.com", "x"],
  ["wa.me", "whatsapp"],
  ["whatsapp.com", "whatsapp"],
  ["t.me", "telegram"],
  ["telegram.me", "telegram"],
  ["telegram.org", "telegram"],
  ["soundcloud.com", "soundcloud"],
  ["spotify.com", "spotify"],
];

export function inferSocialPlatform(link) {
  const label = String(link?.label || link?.displayName || link?.display_name || link?.name || "").toLowerCase();
  const href = typeof (link?.href || link?.url) === "string" ? safeHttpsUrl(link.href || link.url) : "";
  if (href) {
    try {
      const host = new URL(href).hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
      for (const [domain, platform] of SOCIAL_DOMAIN_PLATFORMS) {
        if (host === domain || host.endsWith(`.${domain}`)) return platform;
      }
    } catch {
    }
  }
  if (label.includes("instagram")) return "instagram";
  if (label.includes("facebook")) return "facebook";
  if (label.includes("youtube")) return "youtube";
  if (label.includes("tiktok")) return "tiktok";
  if (label.includes("whatsapp")) return "whatsapp";
  if (label.includes("telegram")) return "telegram";
  if (label.includes("soundcloud")) return "soundcloud";
  if (label.includes("spotify")) return "spotify";
  if (label === "x" || label.includes("twitter") || label.startsWith("x ") || label.startsWith("x(")) return "x";
  return "custom";
}

export function normalizeSocialLink(link, index = 0) {
  if (!link || typeof link !== "object") return null;
  const rawLabel = link.label ?? link.displayName ?? link.display_name ?? link.name;
  const label = typeof rawLabel === "string" ? rawLabel.trim() : "";
  const href = safeHttpsUrl(link.href ?? link.url ?? "");
  if (!label || !href) return null;
  const requestedPlatform = String(link.platform || "").toLowerCase().trim();
  const platform = SOCIAL_PLATFORM_IDS.has(requestedPlatform)
    ? requestedPlatform
    : inferSocialPlatform({ ...link, label, href });
  const isActive = link.isActive ?? link.is_active;
  const rawOrder = link.displayOrder ?? link.display_order;
  const numericOrder = rawOrder === null || rawOrder === undefined || rawOrder === "" ? NaN : Number(rawOrder);
  return {
    platform,
    label,
    href,
    isActive: isActive !== false,
    displayOrder: Number.isFinite(numericOrder) ? numericOrder : index,
  };
}

function sortedNormalizedSocialLinks(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((link, index) => {
      const normalized = normalizeSocialLink(link, index);
      return normalized ? { ...normalized, __index: index } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a.displayOrder - b.displayOrder) || (a.__index - b.__index))
    .map(({ __index, ...link }) => link);
}

export function normalizeSocialLinksForEditor(value) {
  return sortedNormalizedSocialLinks(value);
}

export function sanitizeSocialLinks(value) {
  return sortedNormalizedSocialLinks(value)
    .filter((link) => link.isActive)
    .map((link) => ({ platform: link.platform, label: link.label, href: link.href }));
}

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
    : sanitizeSocialLinks(defaults.socialLinks);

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
      social_links: normalizeSocialLinksForEditor(defaults.socialLinks),
    };
  }
  return {
    station_description: typeof row.station_description === "string" ? row.station_description : "",
    contact_email: typeof row.contact_email === "string" ? row.contact_email : "",
    whatsapp_phone: typeof row.whatsapp_phone === "string" ? row.whatsapp_phone : "",
    whatsapp_url: typeof row.whatsapp_url === "string" ? row.whatsapp_url : "",
    social_links: normalizeSocialLinksForEditor(row.social_links),
  };
}

export function mapSocialLinksToFields(socialLinks) {
  const fields = { instagram: "", facebook: "", youtube: "" };
  for (const link of normalizeSocialLinksForEditor(socialLinks)) {
    if (link.platform === "instagram") fields.instagram = link.href;
    else if (link.platform === "facebook") fields.facebook = link.href;
    else if (link.platform === "youtube") fields.youtube = link.href;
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
