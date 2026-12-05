import test from "node:test";
import assert from "node:assert/strict";
import { hasPermission } from "./authorization.js";

test("master admins with active profiles can perform media actions", () => {
  assert.equal(
    hasPermission({ is_active: true, role: "master_admin" }, [], "publish"),
    true,
  );
  assert.equal(
    hasPermission({ is_active: false, role: "master_admin" }, [], "publish"),
    false,
  );
});

test("normal admins need the requested media permission or manage permission", () => {
  const profile = { is_active: true, role: "admin" };

  assert.equal(
    hasPermission(profile, [{ section: "media", action: "create" }], "create"),
    true,
  );
  assert.equal(
    hasPermission(profile, [{ section: "media", action: "create" }], "publish"),
    false,
  );
  assert.equal(
    hasPermission(profile, [{ section: "media", action: "manage" }], "publish"),
    true,
  );
});
