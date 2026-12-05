import test from "node:test";
import assert from "node:assert/strict";
import { ADMIN_PERMISSION_CATALOG, registerAdminUserRoutes } from "./adminUsers.js";

const masterId = "10000000-0000-4000-8000-000000000001";
const normalId = "20000000-0000-4000-8000-000000000002";

function routeFixture({ actorRole = "master_admin", activeMasterCount = 1, targetRole = "normal_admin", inviteError = null } = {}) {
  const routes = new Map();
  const state = { invited: [], profileInsert: null, profileUpdate: null, permissionInsert: null, permissionDeleteCalled: false };
  const app = {
    get(path, handler) { routes.set(`GET ${path}`, handler); },
    post(path, handler) { routes.set(`POST ${path}`, handler); },
    patch(path, handler) { routes.set(`PATCH ${path}`, handler); },
    delete(path, handler) { routes.set(`DELETE ${path}`, handler); },
  };
  const adminClient = {
    auth: {
      async getUser(token) { return token === "valid-master" || token === "valid-normal" ? { data: { user: { id: token === "valid-master" ? masterId : normalId } }, error: null } : { data: { user: null }, error: new Error("invalid") }; },
      admin: {
        async inviteUserByEmail(email) { state.invited.push(email); return { data: inviteError ? null : { user: { id: normalId, email } }, error: inviteError }; },
        async getUserById(id) { return { data: { user: { id, email: "admin@example.test" } }, error: null }; },
      },
    },
    from(table) {
      const query = {
        select() { return query; },
        eq() { return query; },
        async maybeSingle() { return { data: table === "admin_profiles" ? { user_id: tokenActor === "valid-master" ? masterId : normalId, role: actorRole, is_active: true } : null, error: null }; },
        then(resolve, reject) { return Promise.resolve({ data: [], error: null }).then(resolve, reject); },
      };
      return query;
    },
  };
  let tokenActor = "valid-master";
  const userClientFactory = (token) => {
    tokenActor = token;
    return {
      from(table) {
        let isCount = false;
        const query = {
          select(_columns, options) { isCount = options?.head === true; return query; },
          eq() { return query; },
          order() { return query; },
          async maybeSingle() {
            if (table === "admin_profiles") return { data: { user_id: normalId, role: targetRole, is_active: true }, error: null };
            return { data: null, error: null };
          },
          async single() {
            if (query.updateValues) {
              state.profileUpdate = query.updateValues;
              return { data: { user_id: normalId, role: targetRole, is_active: query.updateValues.is_active ?? true, display_name: query.updateValues.display_name || "New Admin" }, error: null };
            }
            state.profileInsert = query.values;
            return { data: { user_id: normalId, role: "normal_admin", is_active: true, display_name: "New Admin" }, error: null };
          },
          insert(values) { query.values = values; if (table === "admin_permissions") state.permissionInsert = values; return query; },
          update(values) { query.updateValues = values; return query; },
          delete() { state.permissionDeleteCalled = true; return query; },
          then(resolve, reject) {
            if (isCount) return Promise.resolve({ count: activeMasterCount, error: null }).then(resolve, reject);
            return Promise.resolve({ data: [], error: null }).then(resolve, reject);
          },
        };
        return query;
      },
    };
  };
  return registerAdminUserRoutes(app, { adminClient, userClientFactory }).then(() => ({ routes, state }));
}

function request(handler, { token = "valid-master", params = {}, body = {} } = {}) {
  return handler({ headers: { authorization: `Bearer ${token}` }, params, body }, { code() {} });
}

test("permission catalog only lists schema-backed section/action combinations", () => {
  assert.ok(ADMIN_PERMISSION_CATALOG.some(({ section, action }) => section === "podcasts" && action === "publish"));
  assert.ok(ADMIN_PERMISSION_CATALOG.some(({ section, action }) => section === "analytics" && action === "read"));
  assert.ok(!ADMIN_PERMISSION_CATALOG.some(({ section, action }) => section === "analytics" && action !== "read"));
  assert.ok(ADMIN_PERMISSION_CATALOG.some(({ section, action }) => section === "contact_messages" && action === "archive"));
  assert.ok(!ADMIN_PERMISSION_CATALOG.some(({ section }) => section === "admin_accounts" || section === "website_settings" || section === "radio_settings"));
  assert.ok(!ADMIN_PERMISSION_CATALOG.some(({ section, action }) => section === "homepage" && ["publish", "archive"].includes(action)));
});

test("Normal Admin is denied account administration and cannot grant permissions", async () => {
  const { routes, state } = await routeFixture({ actorRole: "normal_admin" });
  await assert.rejects(request(routes.get("GET /v1/admin-users"), { token: "valid-normal" }), (error) => error.statusCode === 403);
  await assert.rejects(request(routes.get("POST /v1/admin-users/:userId/permissions"), { token: "valid-normal", params: { userId: normalId }, body: { section: "news", action: "edit" } }), (error) => error.statusCode === 403);
  assert.equal(state.permissionInsert, null);
});

test("Master Admin grants supported permissions through the signed-in RLS client", async () => {
  const { routes, state } = await routeFixture();
  const result = await request(routes.get("POST /v1/admin-users/:userId/permissions"), { params: { userId: normalId }, body: { section: "news", action: "edit" } });
  assert.deepEqual(result, { granted: true });
  assert.deepEqual(state.permissionInsert, { user_id: normalId, section: "news", action: "edit", granted_by: masterId });
});

test("Master Admin can revoke a permission through the signed-in RLS client", async () => {
  const { routes, state } = await routeFixture();
  const result = await request(routes.get("DELETE /v1/admin-users/:userId/permissions"), { params: { userId: normalId }, body: { section: "news", action: "edit" } });
  assert.deepEqual(result, { granted: false });
  assert.equal(state.permissionDeleteCalled, true);
});

test("unsupported permission combinations are rejected before database writes", async () => {
  const { routes, state } = await routeFixture();
  await assert.rejects(request(routes.get("POST /v1/admin-users/:userId/permissions"), { params: { userId: normalId }, body: { section: "homepage", action: "publish" } }), (error) => error.statusCode === 400);
  assert.equal(state.permissionInsert, null);
});

test("last active Master Admin cannot be deactivated", async () => {
  const { routes } = await routeFixture({ activeMasterCount: 1, targetRole: "master_admin" });
  await assert.rejects(request(routes.get("PATCH /v1/admin-users/:userId"), { params: { userId: normalId }, body: { is_active: false } }), (error) => error.statusCode === 409 && error.code === "last_master_admin_protected");
});

test("account activation updates only the supported active flag", async () => {
  const { routes, state } = await routeFixture();
  const result = await request(routes.get("PATCH /v1/admin-users/:userId"), { params: { userId: normalId }, body: { is_active: false } });
  assert.equal(result.item.is_active, false);
  assert.deepEqual(state.profileUpdate, { is_active: false });
});

test("provisioning invites Auth account and creates only a Normal Admin profile", async () => {
  const { routes, state } = await routeFixture();
  await request(routes.get("POST /v1/admin-users/invitations"), { body: { email: "new.admin@example.test", display_name: "New Admin" } });
  assert.deepEqual(state.invited, ["new.admin@example.test"]);
  assert.deepEqual(state.profileInsert, { user_id: normalId, role: "normal_admin", is_active: true, display_name: "New Admin" });
  assert.ok(!("password" in state.profileInsert));
});

test("Auth email-delivery failure is reported without pretending the profile was invited", async () => {
  const { routes, state } = await routeFixture({ inviteError: Object.assign(new Error("SMTP not configured"), { code: "email_send_failed" }) });
  await assert.rejects(request(routes.get("POST /v1/admin-users/invitations"), { body: { email: "new.admin@example.test" } }), (error) => error.statusCode === 503 && error.safeMessage.includes("SMTP configuration"));
  assert.equal(state.profileInsert, null);
});
