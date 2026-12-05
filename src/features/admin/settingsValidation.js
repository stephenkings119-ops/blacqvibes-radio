import { safeHttpsUrl, safeStreamUrl } from "../../data/siteSettingsMapping.js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const socialFields = ["instagram", "facebook", "youtube"];

export function isActiveMasterAdmin(profile) {
  return profile?.role === "master_admin" && profile?.is_active === true;
}

export function validateWebsiteSettings(values) {
  const errors = {};
  const email = String(values.contact_email || "").trim();
  if (email && (email.length > 254 || !emailPattern.test(email))) {
    errors.contact_email = "Enter a valid contact email address.";
  }
  if (containsControlCharacters(values.station_description || "")) {
    errors.station_description = "The description contains unsupported control characters.";
  }
  if (containsControlCharacters(values.whatsapp_phone || "")) {
    errors.whatsapp_phone = "Enter a valid WhatsApp contact number.";
  }
  if (String(values.whatsapp_url || "").trim() && !safeHttpsUrl(values.whatsapp_url)) {
    errors.whatsapp_url = "Use a valid HTTPS WhatsApp URL without embedded credentials.";
  }
  for (const key of socialFields) {
    if (String(values[key] || "").trim() && !safeHttpsUrl(values[key])) {
      errors[key] = "Use a valid HTTPS link without embedded credentials.";
    }
  }
  return errors;
}

export function validateRadioStreamUrl(value) {
  const normalized = String(value || "").trim();
  if (normalized && !safeStreamUrl(normalized)) {
    return "Enter a valid HTTP or HTTPS stream URL without embedded credentials.";
  }
  return "";
}

export function buildSocialLinks(values, existingLinks = []) {
  const labels = { instagram: "INSTAGRAM", facebook: "FACEBOOK", youtube: "YOUTUBE" };
  const known = new Set(Object.values(labels));
  const extra = (Array.isArray(existingLinks) ? existingLinks : []).filter((item) =>
    item && typeof item.label === "string" && !known.has(item.label.trim().toUpperCase()) &&
    typeof item.href === "string" && safeHttpsUrl(item.href),
  ).map((item) => ({ label: item.label.trim(), href: safeHttpsUrl(item.href) }));
  const configured = socialFields.filter((key) => String(values[key] || "").trim())
    .map((key) => ({ label: labels[key], href: safeHttpsUrl(values[key]) }));
  return [...configured, ...extra];
}

function containsControlCharacters(value) {
  return [...String(value)].some((character) => {
    const code = character.codePointAt(0);
    return code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127;
  });
}
