import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app.js";
import { validateContactSubmission } from "./contact.js";

const validMessage = {
  name: "Radio Listener",
  email: "listener@example.com",
  enquiryType: "general",
  message: "A note for the station.",
};

function fixture({ permissions = [], allowRate = true, userClientFactory } = {}) {
  const state = { inserted: [], rateCalls: 0, updates: [], reads: 0, messageStatus: "new" };
  const adminClient = {
    auth: { async getUser(token) { return token === "admin-token" ? { data: { user: { id: "admin-id" } }, error: null } : { data: { user: null }, error: new Error("invalid") }; } },
    from(table) {
      const query = {
        select() { return query; },
        eq() { return query; },
        async maybeSingle() { return { data: table === "admin_profiles" ? { user_id: "admin-id", role: "normal_admin", is_active: true } : null, error: null }; },
        then(resolve, reject) { return Promise.resolve({ data: permissions, error: null }).then(resolve, reject); },
        async insert(values) { state.inserted.push(values); return { error: null }; },
      };
      return query;
    },
    async rpc(_name, args) {
      state.rateCalls += 1;
      assert.match(args.p_key_hash, /^\\x[0-9a-f]{64}$/);
      return { data: allowRate, error: null };
    },
  };
  const defaultUserClientFactory = () => ({
    from() {
      let patch = null;
      const query = {
        select() { return query; },
        order() { return query; },
        eq() { return query; },
        or() { return query; },
        range() { state.reads += 1; return query; },
        update(values) { patch = values; return query; },
        async maybeSingle() {
          if (patch) { state.updates.push(patch); state.messageStatus = patch.status; }
          return { data: { id: "00000000-0000-4000-8000-000000000001", status: patch?.status || state.messageStatus }, error: null };
        },
        then(resolve, reject) { return Promise.resolve({ data: [{ id: "00000000-0000-4000-8000-000000000001", status: "new" }], count: 1, error: null }).then(resolve, reject); },
      };
      return query;
    },
  });
  return (async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "blacq-contact-test-"));
    const config = {
      supabaseUrl: "http://127.0.0.1:54321", publishableKey: "test-publishable",
      serviceRoleKey: "test-service-role-only-server-side", allowedOrigins: ["http://localhost:5173"],
      imageMaxBytes: 10 * 1024 * 1024, audioMaxBytes: 200 * 1024 * 1024,
      logLevel: "silent", maxConcurrentUploads: 1, requestTimeoutMs: 900_000,
      rateLimitMax: 2, rateLimitWindowMs: 60_000, contactRateLimitMax: 5,
      contactRateLimitWindowSeconds: 3600, tempUploadDir: tempRoot,
      storageUploadUrl: "http://127.0.0.1:54321/storage/v1/upload/resumable",
    };
    const app = await createApp({ config, adminClient, userClientFactory: userClientFactory || defaultUserClientFactory });
    return { app, state, close: async () => { await app.close(); await rm(tempRoot, { recursive: true, force: true }); } };
  })();
}

function publicRequest(app, key, body = validMessage) {
  return app.inject({ method: "POST", url: "/v1/contact-messages", headers: { "content-type": "application/json", "idempotency-key": key }, payload: body });
}

test("contact submission validates schema lengths and rejects oversized messages", () => {
  assert.deepEqual(validateContactSubmission(validMessage).error, undefined);
  assert.match(validateContactSubmission({ ...validMessage, email: "bad" }).error, /email/);
  assert.match(validateContactSubmission({ ...validMessage, name: "x".repeat(161) }).error, /Name/);
  assert.match(validateContactSubmission({ ...validMessage, message: "x".repeat(20001) }).error, /20,000/);
});

test("valid message uses schema defaults for status and retention and consumes keyed limits", async () => {
  const testFixture = await fixture();
  try {
    const response = await publicRequest(testFixture.app, "submission-key-0001");
    assert.equal(response.statusCode, 201);
    assert.equal(testFixture.state.inserted.length, 1);
    assert.deepEqual(Object.keys(testFixture.state.inserted[0]).sort(), ["enquiry_type", "message", "sender_email", "sender_name"]);
    assert.equal(testFixture.state.rateCalls, 2);
  } finally { await testFixture.close(); }
});

test("invalid and oversized HTTP submissions never reach database insertion", async () => {
  const testFixture = await fixture();
  try {
    const invalid = await publicRequest(testFixture.app, "submission-key-0002", { ...validMessage, email: "bad" });
    const oversized = await publicRequest(testFixture.app, "submission-key-0003", { ...validMessage, message: "x".repeat(20001) });
    assert.equal(invalid.statusCode, 400);
    assert.equal(oversized.statusCode, 400);
    assert.equal(testFixture.state.inserted.length, 0);
  } finally { await testFixture.close(); }
});

test("idempotency key prevents duplicate inserts", async () => {
  const testFixture = await fixture();
  try {
    const first = await publicRequest(testFixture.app, "submission-key-0004");
    const duplicate = await publicRequest(testFixture.app, "submission-key-0004");
    assert.equal(first.statusCode, 201);
    assert.equal(duplicate.statusCode, 201);
    assert.equal(testFixture.state.inserted.length, 1);
    assert.equal(testFixture.state.rateCalls, 2);
  } finally { await testFixture.close(); }
});

test("contact limiter rejects requests without inserting", async () => {
  const testFixture = await fixture({ allowRate: false });
  try {
    const response = await publicRequest(testFixture.app, "submission-key-0005");
    assert.equal(response.statusCode, 429);
    assert.equal(testFixture.state.inserted.length, 0);
  } finally { await testFixture.close(); }
});

test("unauthorized inbox access is rejected before user-scoped RLS queries", async () => {
  const testFixture = await fixture({ permissions: [] });
  try {
    const response = await testFixture.app.inject({ method: "GET", url: "/v1/contact-messages" });
    assert.equal(response.statusCode, 401);
    assert.equal(testFixture.state.reads, 0);
  } finally { await testFixture.close(); }
});

test("authorized inbox read and status updates use the authenticated user client", async () => {
  const testFixture = await fixture({ permissions: [{ section: "contact_messages", action: "read" }, { section: "contact_messages", action: "edit" }] });
  try {
    const headers = { authorization: "Bearer admin-token" };
    const inbox = await testFixture.app.inject({ method: "GET", url: "/v1/contact-messages?page=1&pageSize=10&status=new&search=listener", headers });
    assert.equal(inbox.statusCode, 200);
    assert.equal(inbox.json().items.length, 1);
    const update = await testFixture.app.inject({ method: "PATCH", url: "/v1/contact-messages/00000000-0000-4000-8000-000000000001", headers, payload: { status: "replied" } });
    assert.equal(update.statusCode, 200);
    assert.deepEqual(testFixture.state.updates, [{ status: "replied" }]);
  } finally { await testFixture.close(); }
});

test("archive and restore require archive permission", async () => {
  const testFixture = await fixture({ permissions: [{ section: "contact_messages", action: "edit" }] });
  try {
    const response = await testFixture.app.inject({ method: "PATCH", url: "/v1/contact-messages/00000000-0000-4000-8000-000000000001", headers: { authorization: "Bearer admin-token" }, payload: { status: "archived" } });
    assert.equal(response.statusCode, 403);
    assert.equal(testFixture.state.updates.length, 0);
  } finally { await testFixture.close(); }
});

test("archive and restore are available only through the archive permission", async () => {
  const testFixture = await fixture({ permissions: [{ section: "contact_messages", action: "archive" }] });
  try {
    const headers = { authorization: "Bearer admin-token" };
    const archived = await testFixture.app.inject({ method: "PATCH", url: "/v1/contact-messages/00000000-0000-4000-8000-000000000001", headers, payload: { status: "archived" } });
    const restored = await testFixture.app.inject({ method: "PATCH", url: "/v1/contact-messages/00000000-0000-4000-8000-000000000001", headers, payload: { status: "new" } });
    assert.equal(archived.statusCode, 200);
    assert.equal(restored.statusCode, 200);
    assert.deepEqual(testFixture.state.updates, [{ status: "archived" }, { status: "new" }]);
  } finally { await testFixture.close(); }
});

test("RLS denial from the authenticated client is not bypassed or exposed", async () => {
  const deniedUserClient = () => ({
    from() {
      const query = {
        update() { return query; },
        eq() { return query; },
        select() { return query; },
        async maybeSingle() { return { data: null, error: Object.assign(new Error("row-level security denied detail"), { code: "42501" }) }; },
      };
      return query;
    },
  });
  const testFixture = await fixture({ permissions: [{ section: "contact_messages", action: "edit" }], userClientFactory: deniedUserClient });
  try {
    const response = await testFixture.app.inject({ method: "PATCH", url: "/v1/contact-messages/00000000-0000-4000-8000-000000000001", headers: { authorization: "Bearer admin-token" }, payload: { status: "read" } });
    assert.equal(response.statusCode, 500);
    assert.equal(response.json().error, "The request could not be completed.");
    assert.doesNotMatch(response.body, /row-level security denied detail/);
  } finally { await testFixture.close(); }
});
