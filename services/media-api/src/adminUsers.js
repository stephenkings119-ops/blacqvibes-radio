import { authenticateAdmin } from "./authorization.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const ADMIN_PERMISSION_CATALOG = Object.entries({
  presenters: ["read", "create", "edit", "publish", "archive", "manage"],
  shows: ["read", "create", "edit", "publish", "archive", "manage"],
  podcasts: ["read", "create", "edit", "publish", "archive", "manage"],
  mixes: ["read", "create", "edit", "publish", "archive", "manage"],
  news: ["read", "create", "edit", "publish", "archive", "manage"],
  homepage: ["read", "create", "edit", "manage"],
  media: ["read", "create", "publish", "manage"],
  contact_messages: ["read", "edit", "archive", "manage"],
  analytics: ["read"],
  admin_activity: ["read"],
}).flatMap(([section, actions]) => actions.map((action) => ({ section, action })));

function fail(message, statusCode, code, { exposeSafely = false } = {}) {
  throw Object.assign(new Error(message), {
    statusCode,
    code,
    ...(exposeSafely ? { safeMessage: message } : {}),
  });
}

function hasControlCharacters(value) {
  return [...value].some((character) => {
    const code = character.codePointAt(0);
    return code <= 31 || code === 127;
  });
}

async function requireMaster(request, adminClient) {
  const admin = await authenticateAdmin({
    authorization: request.headers.authorization,
    adminClient,
    action: "read",
    section: "admin_accounts",
  });
  if (admin.profile.role !== "master_admin") {
    fail("Master Admin access is required.", 403, "master_admin_required");
  }
  return admin;
}

async function loadAdministratorUsers(adminClient, client) {
  const [{ data: profiles, error: profileError }, { data: permissions, error: permissionError }] = await Promise.all([
    client.from("admin_profiles").select("user_id,role,is_active,display_name,created_at,updated_at").order("created_at", { ascending: false }),
    client.from("admin_permissions").select("user_id,section,action,granted_by,created_at"),
  ]);
  if (profileError) throw profileError;
  if (permissionError) throw permissionError;

  const items = await Promise.all((profiles || []).map(async (profile) => {
    const { data, error } = await adminClient.auth.admin.getUserById(profile.user_id);
    if (error && error.status !== 404) throw error;
    return {
      ...profile,
      email: data?.user?.email || "Unavailable",
      permissions: (permissions || []).filter((permission) => permission.user_id === profile.user_id),
    };
  }));
  return items;
}

export async function registerAdminUserRoutes(app, { adminClient, userClientFactory }) {
  app.get("/v1/admin-users", async (request) => {
    const admin = await requireMaster(request, adminClient);
    const client = userClientFactory(admin.accessToken);
    return { items: await loadAdministratorUsers(adminClient, client), permissionCatalog: ADMIN_PERMISSION_CATALOG };
  });

  app.post("/v1/admin-users/invitations", async (request, reply) => {
    const admin = await requireMaster(request, adminClient);
    const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
    const displayName = typeof request.body?.display_name === "string" ? request.body.display_name.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      fail("Enter a valid administrator email address.", 400, "invalid_admin_email");
    }
    if (displayName.length > 120 || hasControlCharacters(displayName)) {
      fail("Display name must be 120 characters or fewer.", 400, "invalid_display_name");
    }

    const invite = await adminClient.auth.admin.inviteUserByEmail(email);
    if (invite.error) {
      if (/already|registered|exists/i.test(invite.error.message || "")) {
        fail("An Auth account already exists for that email.", 409, "admin_email_exists");
      }
      if (/email|smtp|mail|send/i.test(`${invite.error.message || ""} ${invite.error.code || ""}`)) {
        fail("Supabase Auth could not send the invitation email. Check local SMTP configuration. No admin profile was created; Auth may have partially created the user, so review Auth Users before retrying.", 503, "admin_invite_email_failed", { exposeSafely: true });
      }
      throw invite.error;
    }
    const userId = invite.data?.user?.id;
    if (!userId) fail("Supabase did not return the invited account.", 502, "admin_invite_incomplete");

    const client = userClientFactory(admin.accessToken);
    const { data: profile, error } = await client.from("admin_profiles").insert({
      user_id: userId,
      role: "normal_admin",
      is_active: true,
      display_name: displayName || null,
    }).select("user_id,role,is_active,display_name,created_at,updated_at").single();
    if (error) {
      // Auth invitations cannot be rolled back safely here. Do not delete Auth users;
      // return a clear operational error and leave the invited account unprivileged.
      fail("Supabase accepted the invite request, but its admin profile could not be created. The Auth email delivery is not independently confirmed; contact a Master Admin to finish setup.", 503, "admin_profile_provisioning_failed", { exposeSafely: true });
    }
    reply.code(201);
    return { item: { ...profile, email, permissions: [] } };
  });

  app.patch("/v1/admin-users/:userId", async (request) => {
    const admin = await requireMaster(request, adminClient);
    const userId = request.params.userId;
    if (!UUID.test(userId || "")) fail("Choose a valid administrator.", 400, "invalid_admin_id");
    const body = request.body || {};
    const keys = Object.keys(body);
    if (!keys.length || keys.some((key) => !["display_name", "is_active"].includes(key))) {
      fail("Only display name and account status can be changed here.", 400, "unsupported_admin_profile_update");
    }
    if ("display_name" in body && body.display_name !== null && (typeof body.display_name !== "string" || body.display_name.trim().length > 120 || hasControlCharacters(body.display_name))) {
      fail("Display name must be 120 characters or fewer.", 400, "invalid_display_name");
    }
    if ("is_active" in body && typeof body.is_active !== "boolean") {
      fail("Choose a valid account status.", 400, "invalid_admin_status");
    }

    const client = userClientFactory(admin.accessToken);
    const { data: target, error: lookupError } = await client.from("admin_profiles")
      .select("user_id,role,is_active").eq("user_id", userId).maybeSingle();
    if (lookupError) throw lookupError;
    if (!target) fail("Administrator profile was not found.", 404, "admin_profile_not_found");
    if (target.role === "master_admin" && body.is_active === false && target.is_active) {
      const { count, error } = await client.from("admin_profiles").select("user_id", { count: "exact", head: true })
        .eq("role", "master_admin").eq("is_active", true);
      if (error) throw error;
      if ((count || 0) <= 1) fail("The last active Master Admin cannot be deactivated.", 409, "last_master_admin_protected");
    }

    const update = {};
    if ("display_name" in body) update.display_name = body.display_name?.trim() || null;
    if ("is_active" in body) update.is_active = body.is_active;
    const { data, error } = await client.from("admin_profiles").update(update).eq("user_id", userId)
      .select("user_id,role,is_active,display_name,created_at,updated_at").single();
    if (error) throw error;
    const { data: authData } = await adminClient.auth.admin.getUserById(userId);
    const { data: permissions, error: permissionError } = await client.from("admin_permissions")
      .select("user_id,section,action,granted_by,created_at").eq("user_id", userId);
    if (permissionError) throw permissionError;
    return { item: { ...data, email: authData?.user?.email || "Unavailable", permissions: permissions || [] } };
  });

  app.post("/v1/admin-users/:userId/permissions", async (request) => {
    const admin = await requireMaster(request, adminClient);
    const userId = request.params.userId;
    const { section, action } = request.body || {};
    if (!UUID.test(userId || "")) fail("Choose a valid administrator.", 400, "invalid_admin_id");
    if (!ADMIN_PERMISSION_CATALOG.some((permission) => permission.section === section && permission.action === action)) {
      fail("That permission is not available for administrator accounts.", 400, "unsupported_admin_permission");
    }
    const client = userClientFactory(admin.accessToken);
    const { data: target, error: lookupError } = await client.from("admin_profiles").select("role")
      .eq("user_id", userId).maybeSingle();
    if (lookupError) throw lookupError;
    if (!target) fail("Administrator profile was not found.", 404, "admin_profile_not_found");
    if (target.role !== "normal_admin") fail("Permissions can only be assigned to Normal Admin accounts.", 409, "master_permissions_protected");
    const { data: existing, error: existingError } = await client.from("admin_permissions").select("user_id")
      .eq("user_id", userId).eq("section", section).eq("action", action).maybeSingle();
    if (existingError) throw existingError;
    if (existing) return { granted: true, unchanged: true };
    const { error } = await client.from("admin_permissions").insert({ user_id: userId, section, action, granted_by: admin.userId });
    if (error) throw error;
    return { granted: true };
  });

  app.delete("/v1/admin-users/:userId/permissions", async (request) => {
    const admin = await requireMaster(request, adminClient);
    const userId = request.params.userId;
    const { section, action } = request.body || {};
    if (!UUID.test(userId || "")) fail("Choose a valid administrator.", 400, "invalid_admin_id");
    if (!ADMIN_PERMISSION_CATALOG.some((permission) => permission.section === section && permission.action === action)) {
      fail("That permission is not available for administrator accounts.", 400, "unsupported_admin_permission");
    }
    const client = userClientFactory(admin.accessToken);
    const { data: target, error: lookupError } = await client.from("admin_profiles").select("role")
      .eq("user_id", userId).maybeSingle();
    if (lookupError) throw lookupError;
    if (!target) fail("Administrator profile was not found.", 404, "admin_profile_not_found");
    if (target.role !== "normal_admin") fail("Master Admin access cannot be changed through granular permissions.", 409, "master_permissions_protected");
    const { error } = await client.from("admin_permissions").delete().eq("user_id", userId).eq("section", section).eq("action", action);
    if (error) throw error;
    return { granted: false };
  });
}
