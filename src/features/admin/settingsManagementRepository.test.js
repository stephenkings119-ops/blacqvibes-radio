import test from "node:test";
import assert from "node:assert/strict";
import { mapPublicSiteSettings } from "../../data/siteSettingsMapping.js";
import { loadSettings, saveRadioSettings, saveWebsiteSettings } from "./settingsManagementRepository.js";
import { isActiveMasterAdmin, validateRadioStreamUrl, validateWebsiteSettings } from "./settingsValidation.js";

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
  assert.equal(defaults.brand.location, "ELDORET, KENYA");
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
      { label: "INSTAGRAM", href: "https://instagram.com/blacqvibes" },
      { label: "TIKTOK", href: "https://tiktok.com/@blacqvibes" },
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
