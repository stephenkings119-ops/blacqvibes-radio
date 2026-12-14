import { SOCIAL_PLATFORMS, normalizeSocialLink, safeHttpsUrl, safeStreamUrl } from "../../data/siteSettingsMapping.js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const socialFields = ["instagram", "facebook", "youtube"];
const socialPlatformIds = new Set(SOCIAL_PLATFORMS.map((platform) => platform.id));

export function isActiveMasterAdmin(profile) {
  return profile?.role === "master_admin" && profile?.is_active === true;
}

export function validateSocialAccounts(accounts) {
  const errors = {};
  if (!Array.isArray(accounts)) return errors;
  accounts.forEach((account, index) => {
    const platform = String(account?.platform || "").toLowerCase().trim();
    const label = String(account?.label ?? account?.displayName ?? account?.display_name ?? account?.name ?? "").trim();
    const href = String(account?.href ?? account?.url ?? "").trim();
    if (!platform || !socialPlatformIds.has(platform)) {
      errors[`socialAccounts.${index}.platform`] = "Choose a social media platform for each account.";
    }
    if (!label) {
      errors[`socialAccounts.${index}.label`] = "Enter a display name for each social media account.";
    } else if (label.length > 80) {
      errors[`socialAccounts.${index}.label`] = "Display names must be 80 characters or fewer.";
    } else if (containsControlCharacters(label)) {
      errors[`socialAccounts.${index}.label`] = "Display names contain unsupported control characters.";
    }
    if (!href) {
      errors[`socialAccounts.${index}.href`] = "Enter a profile URL for each social media account.";
    } else if (!safeHttpsUrl(href)) {
      errors[`socialAccounts.${index}.href`] = "Use a valid HTTPS profile URL without embedded credentials. Unsafe schemes such as javascript: are not allowed.";
    }
  });
  return errors;
}

export function findDuplicateSocialUrls(accounts) {
  if (!Array.isArray(accounts)) return [];
  const seen = new Map();
  const warnings = [];
  accounts.forEach((account, index) => {
    const href = safeHttpsUrl(account?.href ?? account?.url ?? "");
    if (!href) return;
    if (seen.has(href)) {
      warnings.push(`Duplicate profile URL: ${href} is used more than once.`);
    } else {
      seen.set(href, index);
    }
  });
  return warnings;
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
  if (Array.isArray(values.socialAccounts)) {
    Object.assign(errors, validateSocialAccounts(values.socialAccounts));
  } else {
    for (const key of socialFields) {
      if (String(values[key] || "").trim() && !safeHttpsUrl(values[key])) {
        errors[key] = "Use a valid HTTPS link without embedded credentials.";
      }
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
  if (Array.isArray(values.socialAccounts)) {
    return values.socialAccounts
      .map((link, index) => normalizeSocialLink(link, index))
      .filter(Boolean)
      .map((link, index) => ({ ...link, displayOrder: index }));
  }
  const labels = { instagram: "INSTAGRAM", facebook: "FACEBOOK", youtube: "YOUTUBE" };
  const configured = socialFields.filter((key) => String(values[key] || "").trim())
    .map((key, index) => ({
      platform: key,
      label: labels[key],
      href: safeHttpsUrl(values[key]),
      isActive: true,
      displayOrder: index,
    }))
    .filter((link) => link.href);
  const extra = (Array.isArray(existingLinks) ? existingLinks : [])
    .map((link, index) => normalizeSocialLink(link, index))
    .filter((link) => link && !socialFields.includes(link.platform))
    .map((link, index) => ({ ...link, displayOrder: configured.length + index }));
  return [...configured, ...extra];
}

function containsControlCharacters(value) {
  return [...String(value)].some((character) => {
    const code = character.codePointAt(0);
    return code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127;
  });
}
