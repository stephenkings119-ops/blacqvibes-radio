import { siteConfig } from "../config/site.js";

export const HOMEPAGE_SECTION_KEYS = [
  "shows",
  "presenters",
  "podcasts",
  "mixes",
  "news",
  "cta",
];

export const DEFAULT_HOMEPAGE_SECTIONS = [
  {
    key: "shows",
    visible: true,
    eyebrow: "ON THE FREQUENCY",
    title: "FEATURED SHOWS",
    description: "",
    actionLabel: "ALL SHOWS",
    actionTo: "/shows",
    emptyMessage: "Featured shows will appear here when published.",
  },
  {
    key: "presenters",
    visible: true,
    eyebrow: "THE VOICES",
    title: "MEET THE PRESENTERS",
    description: "",
    actionLabel: "ALL SHOWS",
    actionTo: "/shows",
    emptyMessage: "Presenter profiles will appear here when published.",
  },
  {
    key: "podcasts",
    visible: true,
    eyebrow: "LISTEN ON DEMAND",
    title: "FEATURED PODCASTS",
    description: "",
    actionLabel: "ALL PODCASTS",
    actionTo: "/podcasts",
    emptyMessage: "The latest podcast episodes will appear here when published.",
  },
  {
    key: "mixes",
    visible: true,
    eyebrow: "DJ MIXES",
    title: "FEATURED MIXES",
    description: "",
    actionLabel: "ALL MIXES",
    actionTo: "/mixes",
    emptyMessage: "Featured DJ mixes will appear here when published.",
  },
  {
    key: "news",
    visible: true,
    eyebrow: "STAY INFORMED",
    title: "MUSIC & ENTERTAINMENT NEWS",
    description: "",
    actionLabel: "ALL NEWS",
    actionTo: "/news",
    emptyMessage: "The latest station news will appear here when published.",
  },
  {
    key: "cta",
    visible: true,
    eyebrow: "THE BROADCAST",
    title: "LISTEN LIVE.",
    description:
      "Online radio streaming live from Kenya. Press play and turn the sound of a new generation all the way up.",
    actionLabel: "LISTEN LIVE",
    actionTo: "/live",
    emptyMessage: "",
  },
];

const SECTION_TEXT_FIELDS = [
  "eyebrow",
  "title",
  "description",
  "actionLabel",
  "actionTo",
  "emptyMessage",
];

export function normalizeHomepageSections(value) {
  const defaultsByKey = new Map(
    DEFAULT_HOMEPAGE_SECTIONS.map((section) => [section.key, section]),
  );
  const seen = new Set();
  const normalized = [];

  if (Array.isArray(value)) {
    value.forEach((entry) => {
      if (!entry || typeof entry !== "object") return;
      const defaults = defaultsByKey.get(entry.key);
      if (!defaults || seen.has(entry.key)) return;
      seen.add(entry.key);
      const section = { ...defaults, key: entry.key, visible: entry.visible !== false };
      SECTION_TEXT_FIELDS.forEach((field) => {
        if (typeof entry[field] === "string" && entry[field].trim()) {
          section[field] = entry[field].trim();
        }
      });
      section.actionTo = safeHomepageDestination(section.actionTo, defaults.actionTo);
      normalized.push(section);
    });
  }

  DEFAULT_HOMEPAGE_SECTIONS.forEach((defaults) => {
    if (!seen.has(defaults.key)) normalized.push({ ...defaults });
  });
  return normalized;
}

export function safeInternalDestination(value, fallback) {
  if (typeof value !== "string") return fallback;
  const destination = value.trim();
  if (!destination || /[\u0000-\u0020\u007f\\]/.test(destination)) return fallback;
  if (!destination.startsWith("/") || destination.startsWith("//")) return fallback;
  return destination;
}

export function safeHomepageDestination(value, fallback) {
  if (typeof value !== "string") return fallback;
  const destination = value.trim();
  if (!destination || /[\u0000-\u0020\u007f\\]/.test(destination)) return fallback;
  if (destination.startsWith("/")) {
    return destination.startsWith("//") ? fallback : destination;
  }
  try {
    const url = new URL(destination);
    if (url.protocol !== "https:" || url.username || url.password) return fallback;
    return url.href;
  } catch {
    return fallback;
  }
}

export function mapHomepageSettings(row, heroImageUrl = null, heroImageAlt = "") {
  const text = (value) => (typeof value === "string" ? value.trim() : "");
  return {
    hero: {
      eyebrow: "ONLINE RADIO · MUSIC · ENTERTAINMENT",
      headline: text(row?.hero_headline) || siteConfig.station.footerTagline,
      description: text(row?.hero_description),
      imageSrc: heroImageUrl || null,
      imageAlt: heroImageAlt || "",
      primary: {
        label: text(row?.hero_primary_label) || "LISTEN LIVE",
        to: safeHomepageDestination(row?.hero_primary_destination, "/live"),
      },
      secondary: {
        label: text(row?.hero_secondary_label) || "EXPLORE SHOWS",
        to: safeHomepageDestination(row?.hero_secondary_destination, "/shows"),
      },
    },
    sections: normalizeHomepageSections(row?.sections),
  };
}
