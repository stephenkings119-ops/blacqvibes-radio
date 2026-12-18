import test from "node:test";
import assert from "node:assert/strict";
import { mapPublicSiteSettings, normalizeSocialLinksForEditor, sanitizeSocialLinks } from "../../data/siteSettingsMapping.js";
import { loadSettings, saveRadioSettings, saveWebsiteSettings } from "./settingsManagementRepository.js";
import { findDuplicateSocialUrls, isActiveMasterAdmin, validateRadioStreamUrl, validateSocialAccounts, validateWebsiteSettings } from "./settingsValidation.js";

function mockClient({ records = {}, upsertError = null } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      const query = {
        select() { return query; },
        eq() { return query; },
        maybeSingle() { return Promise.resolve({ data: records[table] || null, error: null }); },
        upsert(payload, options) { calls.push({ table, payload, options }); query.payload = payload; return query; },
        single() { return Promise.resolve({ data: query.payload, error: upsertError }); },
      };
      return query;
    },
  };
}

test("missing database settings use reviewed public defaults and deployment stream fallback", () => {
  const defaults = mapPublicSiteSettings(null, null, "https://stream.example/live");
  assert.equal(defaults.station.name, "BlacqVibes Radio");
  assert.equal(defaults.brand.location, "KENYA");
  assert.equal(defaults.radioStreamUrl, "https://stream.example/live");

  const client = mockClient();
  return loadSettings({ client, fallbackStreamUrl: "https://stream.example/live" }).then((settings) => {
    assert.equal(settings.website.contact_email, "radioblacqvibes@gmail.com");
    assert.equal(settings.radioStreamUrl, "https://stream.example/live");
  });
});

test("an existing null radio setting explicitly disables the environment fallback", () => {
  const mapped = mapPublicSiteSettings(null, { stream_url: null }, "https://stream.example/live");
  assert.equal(mapped.radioStreamUrl, "");
});

test("public settings map supported database fields and discard unsafe public URLs", () => {
  const mapped = mapPublicSiteSettings({
    station_description: "Updated station description",
    contact_email: "hello@example.com",
    whatsapp_phone: "+254700000000",
    whatsapp_url: "javascript:alert(1)",
    social_links: [
      { label: "INSTAGRAM", href: "https://instagram.com/blacqvibes" },
      { label: "YOUTUBE", href: "javascript:alert(1)" },
    ],
  }, { stream_url: "ftp://stream.example/live" }, "https://fallback.example/live");
  assert.equal(mapped.station.description, "Updated station description");
  assert.equal(mapped.contact.email.href, "mailto:hello@example.com");
  assert.equal(mapped.contact.whatsapp.href, "");
  assert.deepEqual(mapped.socialLinks.map((link) => link.label), ["INSTAGRAM"]);
  assert.equal(mapped.radioStreamUrl, "");
});

test("settings access follows the existing Master Admin only policies", () => {
  assert.equal(isActiveMasterAdmin({ role: "master_admin", is_active: true }), true);
  assert.equal(isActiveMasterAdmin({ role: "master_admin", is_active: false }), false);
  assert.equal(isActiveMasterAdmin({ role: "normal_admin", is_active: true }), false);
});

test("website and radio URL validation accepts safe HTTPS/HTTP and rejects unsafe schemes", () => {
  assert.deepEqual(validateWebsiteSettings({
    station_description: "Station from Eldoret",
    contact_email: "hello@example.com",
    whatsapp_phone: "+254700000000",
    whatsapp_url: "https://wa.me/254700000000",
    instagram: "https://instagram.com/blacqvibes",
    facebook: "",
    youtube: "https://youtube.com/@blacqvibes",
  }), {});
  assert.match(validateWebsiteSettings({ instagram: "javascript:alert(1)" }).instagram, /HTTPS/);
  assert.match(validateWebsiteSettings({ whatsapp_url: "https://user:pass@example.com" }).whatsapp_url, /HTTPS/);
  assert.equal(validateRadioStreamUrl("http://radio.example:8000/live"), "");
  assert.match(validateRadioStreamUrl("javascript:alert(1)"), /HTTP or HTTPS/);
  assert.match(validateRadioStreamUrl("https://user:pass@radio.example/live"), /credentials/);
});

test("website persistence writes only existing columns and preserves unknown social links", async () => {
  const client = mockClient();
  const result = await saveWebsiteSettings({
    station_description: "  BlacqVibes Radio from Eldoret  ",
    contact_email: "hello@example.com",
    whatsapp_phone: "+254700000000",
    whatsapp_url: "https://wa.me/254700000000",
    instagram: "https://instagram.com/blacqvibes",
    facebook: "",
    youtube: "",
  }, [{ label: "TIKTOK", href: "https://tiktok.com/@blacqvibes" }], { client });
  assert.equal(result.singleton, true);
  assert.deepEqual(client.calls[0].payload, {
    singleton: true,
    station_description: "BlacqVibes Radio from Eldoret",
    contact_email: "hello@example.com",
    whatsapp_phone: "+254700000000",
    whatsapp_url: "https://wa.me/254700000000",
    social_links: [
      { platform: "instagram", label: "INSTAGRAM", href: "https://instagram.com/blacqvibes", isActive: true, displayOrder: 0 },
      { platform: "tiktok", label: "TIKTOK", href: "https://tiktok.com/@blacqvibes", isActive: true, displayOrder: 1 },
    ],
  });
  assert.equal(client.calls[0].options.onConflict, "singleton");
});

test("invalid settings are rejected before persistence and stream clearing saves null", async () => {
  const client = mockClient();
  await assert.rejects(saveWebsiteSettings({ youtube: "javascript:alert(1)" }, [], { client }), /HTTPS/);
  await assert.rejects(saveRadioSettings("file:///etc/passwd", { client }), /HTTP or HTTPS/);
  assert.equal(client.calls.length, 0);
  await saveRadioSettings("", { client });
  assert.deepEqual(client.calls[0].payload, { singleton: true, stream_url: null });
});

test("public social links are active-only, ordered, platform-inferred and unsafe entries are dropped", () => {
  const publicLinks = sanitizeSocialLinks([
    { label: "YouTube", href: "https://youtube.com/@blacqvibes_radio", displayOrder: 2 },
    { label: "Instagram", href: "https://www.instagram.com/blacqvibes_radio" },
    { platform: "x", label: "BlacqVibes on X", href: "https://x.com/blacqvibes", isActive: false, displayOrder: 1 },
    { label: "Unsafe", href: "javascript:alert(1)" },
    { label: "Facebook", href: "https://www.facebook.com/profile.php?id=61594540905070", displayOrder: 1 },
  ]);
  assert.deepEqual(publicLinks, [
    { platform: "instagram", label: "Instagram", href: "https://www.instagram.com/blacqvibes_radio" },
    { platform: "facebook", label: "Facebook", href: "https://www.facebook.com/profile.php?id=61594540905070" },
    { platform: "youtube", label: "YouTube", href: "https://youtube.com/@blacqvibes_radio" },
  ]);
  assert.deepEqual(normalizeSocialLinksForEditor([
    { label: "SoundCloud", href: "https://soundcloud.com/blacqvibes", isActive: false },
    { label: "Spotify", href: "https://open.spotify.com/artist/example" },
  ]).map((link) => link.platform), ["soundcloud", "spotify"]);
});

test("social account validation requires platform and display name and allows HTTPS only", () => {
  assert.deepEqual(validateSocialAccounts([
    { platform: "instagram", label: "Instagram", href: "https://www.instagram.com/blacqvibes_radio/" },
  ]), {});
  const errors = validateSocialAccounts([
    { platform: "", label: "", href: "" },
    { platform: "custom", label: "Bad scheme", href: "javascript:alert(1)" },
    { platform: "custom", label: "Data scheme", href: "data:text/html,hello" },
    { platform: "custom", label: "Plain HTTP", href: "http://example.com/profile" },
    { platform: "custom", label: "Credentials", href: "https://user:pass@example.com/profile" },
    { platform: "custom", label: "Malformed", href: "not a url" },
  ]);
  assert.match(errors["socialAccounts.0.platform"], /platform/);
  assert.match(errors["socialAccounts.0.label"], /display name/);
  assert.match(errors["socialAccounts.1.href"], /HTTPS/);
  assert.match(errors["socialAccounts.2.href"], /HTTPS/);
  assert.match(errors["socialAccounts.3.href"], /HTTPS/);
  assert.match(errors["socialAccounts.4.href"], /HTTPS/);
  assert.match(errors["socialAccounts.5.href"], /HTTPS/);
  assert.deepEqual(validateWebsiteSettings({
    socialAccounts: [{ platform: "tiktok", label: "TikTok", href: "https://www.tiktok.com/@blacqvibes" }],
  }), {});
});

test("duplicate social URLs warn without failing validation", () => {
  const accounts = [
    { platform: "instagram", label: "Instagram", href: "https://www.instagram.com/blacqvibes_radio/" },
    { platform: "custom", label: "Mirror", href: "https://www.instagram.com/blacqvibes_radio/" },
  ];
  assert.deepEqual(validateSocialAccounts(accounts), {});
  assert.equal(findDuplicateSocialUrls(accounts).length, 1);
  assert.match(findDuplicateSocialUrls(accounts)[0], /Duplicate/);
});

test("saving social accounts preserves order and inactive state through the existing website_settings column", async () => {
  const client = mockClient();
  await saveWebsiteSettings({
    station_description: "BlacqVibes Radio",
    contact_email: "hello@example.com",
    whatsapp_phone: "+254700000000",
    whatsapp_url: "https://wa.me/254700000000",
    socialAccounts: [
      { platform: "youtube", label: "YouTube", href: "https://youtube.com/@blacqvibes_radio", isActive: true, displayOrder: 9 },
      { platform: "instagram", label: "Instagram", href: "https://www.instagram.com/blacqvibes_radio/", isActive: false, displayOrder: 3 },
    ],
  }, [], { client });
  assert.deepEqual(client.calls[0].payload.social_links, [
    { platform: "youtube", label: "YouTube", href: "https://youtube.com/@blacqvibes_radio", isActive: true, displayOrder: 0 },
    { platform: "instagram", label: "Instagram", href: "https://www.instagram.com/blacqvibes_radio/", isActive: false, displayOrder: 1 },
  ]);
});
