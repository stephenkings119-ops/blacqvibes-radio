export function hasPermission(profile, permissions, action, section = "media") {
  if (!profile?.is_active) return false;
  if (profile.role === "master_admin") return true;
  const actions = Array.isArray(action) ? action : [action];
  return permissions.some(
    (permission) =>
      permission.section === section &&
      (permission.action === "manage" || actions.includes(permission.action)),
  );
}

export async function authenticateAdmin({
  authorization,
  adminClient,
  action,
  section = "media",
}) {
  const match = /^Bearer\s+(\S+)$/i.exec(authorization || "");
  if (!match) {
    throw Object.assign(new Error("A valid bearer token is required."), {
      statusCode: 401,
      code: "missing_bearer_token",
    });
  }

  const accessToken = match[1];
  const { data: userData, error: authError } =
    await adminClient.auth.getUser(accessToken);

  if (authError || !userData?.user) {
    throw Object.assign(new Error("The access token is invalid or expired."), {
      statusCode: 401,
      code: "invalid_access_token",
    });
  }

  const userId = userData.user.id;
  const { data: profile, error: profileError } = await adminClient
    .from("admin_profiles")
    .select("user_id, role, is_active")
    .eq("user_id", userId)
    .maybeSingle();

  if (profileError) throw profileError;
  if (!profile?.is_active) {
    throw Object.assign(new Error("An active admin profile is required."), {
      statusCode: 403,
      code: "inactive_or_missing_admin",
    });
  }

  const { data: permissions, error: permissionError } = await adminClient
    .from("admin_permissions")
    .select("section, action")
    .eq("user_id", userId);

  if (permissionError) throw permissionError;
  if (!hasPermission(profile, permissions || [], action, section)) {
    const actionLabel = Array.isArray(action) ? action.join(" or ") : action;
    throw Object.assign(new Error(`The ${section}.${actionLabel} permission is required.`), {
      statusCode: 403,
      code: `missing_${section}_${Array.isArray(action) ? "access" : action}_permission`,
    });
  }

  return { accessToken, permissions: permissions || [], profile, userId };
}
