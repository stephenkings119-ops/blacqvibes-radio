import test from "node:test";
import assert from "node:assert/strict";
import { getAdminNavigation } from "./adminNavigation.js";

test("Master Admin navigation includes analytics", () => {
  const items = getAdminNavigation({ role: "master_admin" }, []);
  assert.ok(items.some((item) => item.to === "/admin/analytics"));
});

test("Normal Admin analytics navigation requires an explicit analytics permission", () => {
  const withoutPermission = getAdminNavigation({ role: "normal_admin" }, []);
  const withPermission = getAdminNavigation(
    { role: "normal_admin" },
    [{ section: "analytics", action: "read" }],
  );
  assert.ok(!withoutPermission.some((item) => item.to === "/admin/analytics"));
  assert.ok(withPermission.some((item) => item.to === "/admin/analytics"));
});
