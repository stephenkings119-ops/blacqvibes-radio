import test from "node:test";
import assert from "node:assert/strict";
import {
  createHomepagePlacement,
  getNextHomepagePosition,
  hasHomepagePermission,
  isEligibleHomepageItem,
  listHomepageCandidates,
  moveHomepagePlacement,
  setHomepagePlacementActive,
} from "./homepageManagementRepository.js";

test("homepage access grants master admins and only the matching granular permission", () => {
  assert.equal(hasHomepagePermission({ role: "master_admin", is_active: true }, [], "edit"), true);
  assert.equal(hasHomepagePermission({ role: "master_admin", is_active: false }, [], "edit"), false);
  assert.equal(hasHomepagePermission({ role: "normal_admin", is_active: true }, [{ section: "homepage", action: "manage" }], "create"), true);
  assert.equal(hasHomepagePermission({ role: "normal_admin", is_active: true }, [{ section: "news", action: "edit" }], "edit"), false);
});

test("eligibility excludes unpublished, archived, future and parent-ineligible content", () => {
  const now = Date.parse("2026-05-01T12:00:00Z");
  const published = { status: "published", published_at: "2026-05-01T11:00:00Z", archived_at: null };
  assert.equal(isEligibleHomepageItem({ ...published }, "featured_shows", now), true);
  assert.equal(isEligibleHomepageItem({ ...published, published_at: "2026-05-02T11:00:00Z" }, "featured_shows", now), false);
  assert.equal(isEligibleHomepageItem({ ...published, archived_at: "2026-04-30T00:00:00Z" }, "featured_shows", now), false);
  assert.equal(isEligibleHomepageItem({ ...published, podcast: { ...published, status: "draft" } }, "latest_podcasts", now), false);
  assert.equal(isEligibleHomepageItem({ ...published, podcast: { ...published } }, "latest_podcasts", now), true);
  assert.equal(isEligibleHomepageItem({ ...published, released_at: "2026-05-03" }, "featured_mixes", now, "2026-05-02"), false);
});

test("position allocation handles active repository records and fills the first gap", () => {
  assert.equal(getNextHomepagePosition([{ position: 0, isActive: true }, { position: 2, is_active: true }, { position: 1, isActive: false }]), 1);
});

test("candidate query returns only eligible records and includes parent podcast eligibility", async () => {
  const now = new Date("2026-05-01T12:00:00Z");
  const published = { status: "published", published_at: "2026-05-01T11:00:00Z", archived_at: null };
  const records = [
    { id: "one", title: "Current episode", slug: "current", ...published, podcast: { id: "podcast", title: "Show", ...published } },
    { id: "two", title: "Draft parent episode", slug: "draft-parent", ...published, podcast: { id: "podcast-2", title: "Draft", ...published, status: "draft" } },
  ];
  const filters = [];
  const client = {
    from(table) {
      assert.equal(table, "podcast_episodes");
      const query = {
        select(value) { filters.push(["select", value]); return query; },
        eq(...args) { filters.push(["eq", ...args]); return query; },
        not(...args) { filters.push(["not", ...args]); return query; },
        lte(...args) { filters.push(["lte", ...args]); return query; },
        is(...args) { filters.push(["is", ...args]); return query; },
        order(...args) { filters.push(["order", ...args]); return query; },
        then(resolve, reject) { return Promise.resolve({ data: records, error: null }).then(resolve, reject); },
      };
      return query;
    },
  };
  const candidates = await listHomepageCandidates("latest_podcasts", { client, now });
  assert.deepEqual(candidates.map((item) => item.id), ["one"]);
  assert.ok(filters.some((filter) => filter[0] === "eq" && filter[1] === "status" && filter[2] === "published"));
  assert.match(filters.find((filter) => filter[0] === "select")[1], /podcast_episodes_podcast_id_fkey/);
});

test("create uses only the schema-supported relationship for its placement slot", async () => {
  let inserted;
  const row = {
    id: "placement-id", slot: "latest_podcasts", position: 0, episode_id: "episode-id", is_active: true,
    episode: { id: "episode-id", title: "Episode", status: "published", podcast: { title: "Podcast" } },
  };
  const client = {
    from(table) {
      if (table === "podcast_episodes") {
        const query = {
          select() { return query; },
          eq() { return query; },
          not() { return query; },
          lte() { return query; },
          is() { return query; },
          order() { return query; },
          then(resolve, reject) {
            return Promise.resolve({ data: [{ id: "episode-id", title: "Episode", slug: "episode", status: "published", published_at: "2026-05-01T11:00:00Z", archived_at: null, podcast: { id: "podcast-id", title: "Podcast", status: "published", published_at: "2026-05-01T11:00:00Z", archived_at: null } }], error: null }).then(resolve, reject);
          },
        };
        return query;
      }
      assert.equal(table, "homepage_featured_items");
      return {
        insert(values) { inserted = values; return this; },
        select() { return this; },
        async single() { return { data: row, error: null }; },
      };
    },
  };
  const placement = await createHomepagePlacement("latest_podcasts", "episode-id", { client, placements: [] });
  assert.deepEqual(inserted, { slot: "latest_podcasts", position: 0, is_active: true, episode_id: "episode-id" });
  assert.equal(placement.contentTitle, "Episode — Podcast");
});

test("create refuses content that is not eligible before writing a homepage placement", async () => {
  let inserted = false;
  const client = {
    from(table) {
      if (table === "shows") {
        const query = {
          select() { return query; }, eq() { return query; }, not() { return query; },
          lte() { return query; }, is() { return query; }, order() { return query; },
          then(resolve, reject) { return Promise.resolve({ data: [], error: null }).then(resolve, reject); },
        };
        return query;
      }
      return { insert() { inserted = true; return this; } };
    },
  };
  await assert.rejects(createHomepagePlacement("featured_shows", "draft-show", { client, placements: [] }), /currently published content/);
  assert.equal(inserted, false);
});

test("deactivation and reordering use updates only and preserve placement rows", async () => {
  const operations = [];
  const client = {
    from(table) {
      assert.equal(table, "homepage_featured_items");
      const query = {
        update(values) { query.values = values; return query; },
        eq(_column, id) { query.id = id; if (query.values && !query.selected) operations.push({ id, ...query.values }); return query; },
        select() { query.selected = true; return query; },
        async single() {
          if (query.selected) operations.push({ id: query.id, ...query.values });
          return { data: { id: query.id, slot: "featured_shows", position: query.values.position ?? 0, show_id: "show-a", is_active: query.values.is_active ?? false, show: { title: "Show A", status: "published" } }, error: null };
        },
      };
      return query;
    },
  };
  const placement = { id: "show-a-placement", slot: "featured_shows", contentId: "show-a", position: 0, isActive: true };
  await setHomepagePlacementActive(placement, false, { client, placements: [placement] });
  assert.deepEqual(operations[0], { id: "show-a-placement", is_active: false, position: 0 });
  operations.length = 0;

  const rows = [
    { id: "first", slot: "featured_shows", position: 0, isActive: true },
    { id: "second", slot: "featured_shows", position: 1, isActive: true },
  ];
  const moved = await moveHomepagePlacement(rows[1], "up", { client, placements: rows });
  assert.equal(moved, true);
  assert.deepEqual(operations, [
    { id: "second", position: 2 },
    { id: "first", position: 1 },
    { id: "second", position: 0 },
  ]);
});
