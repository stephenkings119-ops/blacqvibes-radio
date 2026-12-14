import test from "node:test";
import assert from "node:assert/strict";
import {
  mapHomepageSettings,
  normalizeHomepageSections,
  safeHomepageDestination,
  safeInternalDestination,
} from "./homepageSettingsMapping.js";

test("defaults apply when no homepage settings row exists", () => {
  const mapped = mapHomepageSettings(null);
  assert.equal(mapped.hero.headline, "THE SOUND OF A NEW GENERATION");
  assert.equal(mapped.hero.description, "");
  assert.equal(mapped.hero.imageSrc, null);
  assert.deepEqual(mapped.hero.primary, { label: "LISTEN LIVE", to: "/live" });
  assert.deepEqual(mapped.hero.secondary, { label: "EXPLORE SHOWS", to: "/shows" });
  assert.deepEqual(
    mapped.sections.map((section) => section.key),
    ["shows", "presenters", "podcasts", "mixes", "news", "cta"],
  );
  assert.ok(mapped.sections.every((section) => section.visible === true));
});

test("database hero values override defaults; unsafe destinations fall back, HTTPS passes", () => {
  const mapped = mapHomepageSettings(
    {
      hero_headline: "  TUNED FOR THE STREETS  ",
      hero_description: "  Real radio from Kenya.  ",
      hero_primary_label: "PLAY NOW",
      hero_primary_destination: "https://example.com/steal",
      hero_secondary_destination: "//evil.example",
    },
    "https://cdn.example/hero.jpg",
    "DJ at work",
  );
  assert.equal(mapped.hero.headline, "TUNED FOR THE STREETS");
  assert.equal(mapped.hero.description, "Real radio from Kenya.");
  assert.equal(mapped.hero.imageSrc, "https://cdn.example/hero.jpg");
  assert.equal(mapped.hero.imageAlt, "DJ at work");
  assert.deepEqual(mapped.hero.primary, { label: "PLAY NOW", to: "https://example.com/steal" });
  assert.equal(mapped.hero.secondary.to, "/shows");
});

test("valid internal and HTTPS destinations are accepted", () => {
  for (const path of ["/live", "/shows", "/podcasts", "/news", "/"]) {
    assert.equal(safeHomepageDestination(path, "/fallback"), path);
  }
  assert.equal(safeHomepageDestination("  /live  ", "/fallback"), "/live");
  assert.equal(
    safeHomepageDestination("https://example.com/path?q=1#top", "/fallback"),
    "https://example.com/path?q=1#top",
  );
  assert.equal(safeHomepageDestination("https://example.com", "/fallback"), "https://example.com/");
});

test("unsafe schemes and tricks are rejected to the fallback", () => {
  const rejected = [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
    "vbscript:msgbox(1)",
    "blob:https://example.com/uuid",
    "file:///etc/passwd",
    "http://example.com/insecure",
    "https://user:password@example.com/",
    "//evil.example/phish",
    "/\\evil.example/phish",
    "\\\\evil.example\\phish",
    "live",
    "https://exa mple.com/",
    "",
    null,
    undefined,
    42,
  ];
  for (const value of rejected) {
    assert.equal(safeHomepageDestination(value, "/fallback"), "/fallback", String(value));
  }
});

test("unsafe section action destinations fall back to section defaults", () => {
  const sections = normalizeHomepageSections([
    { key: "shows", actionTo: "javascript:alert(1)" },
    { key: "news", actionTo: "https://example.com/news-archive" },
  ]);
  assert.equal(sections.find((s) => s.key === "shows").actionTo, "/shows");
  assert.equal(
    sections.find((s) => s.key === "news").actionTo,
    "https://example.com/news-archive",
  );
});

test("section normalization preserves admin order, visibility and custom headings", () => {
  const sections = normalizeHomepageSections([
    { key: "news", visible: false, title: "THE LATEST BUZZ", actionTo: "/news" },
    { key: "shows", title: "   " },
    { key: "not-a-section", title: "Nope" },
    { key: "news", title: "Duplicate" },
  ]);
  assert.equal(sections[0].key, "news");
  assert.equal(sections[0].visible, false);
  assert.equal(sections[0].title, "THE LATEST BUZZ");
  assert.equal(sections[1].key, "shows");
  assert.equal(sections[1].title, "FEATURED SHOWS");
  assert.ok(!sections.some((section) => section.key === "not-a-section"));
  assert.equal(sections.filter((section) => section.key === "news").length, 1);
  assert.deepEqual(
    sections.slice(2).map((section) => section.key),
    ["presenters", "podcasts", "mixes", "cta"],
  );
});

test("internal destinations must be local paths", () => {
  assert.equal(safeInternalDestination("/live", "/shows"), "/live");
  assert.equal(safeInternalDestination("live", "/shows"), "/shows");
  assert.equal(safeInternalDestination("", "/shows"), "/shows");
  assert.equal(safeInternalDestination(null, "/shows"), "/shows");
});
