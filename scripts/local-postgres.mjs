import pg from "pg";

const connectionString = process.env.LOCAL_SUPABASE_DB_URL;
const operation = process.env.LOCAL_SUPABASE_DB_OPERATION || process.argv[2];
const rawArguments = process.env.LOCAL_SUPABASE_DB_ARGUMENTS || "{}";

function fail(message, code = "LOCAL_DB_ERROR") {
  const safeCode = /^[A-Z0-9_]+$/.test(code) ? code : "LOCAL_DB_ERROR";
  console.error(`LOCAL_POSTGRES_ERROR code=${safeCode} message=${message}`);
  process.exitCode = 1;
}

function localError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function sanitizeErrorMessage(error) {
  let message = String(error?.message || "Local PostgreSQL operation failed.");
  if (connectionString) {
    message = message.replaceAll(connectionString, "[REDACTED_DATABASE_URL]");
    try {
      const url = new URL(connectionString);
      for (const value of [url.username, url.password]) {
        if (value) {
          const decoded = decodeURIComponent(value);
          message = message.replaceAll(value, "[REDACTED]");
          if (decoded !== value) {
            message = message.replaceAll(decoded, "[REDACTED]");
          }
        }
      }
    } catch {
      message = "[PostgreSQL connection details were invalid.]";
    }
  }
  return message
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[REDACTED_DATABASE_URL]")
    .replace(/(password\s*[=:]\s*)\S+/gi, "$1[REDACTED]")
    .replace(/(for user\s+)["'][^"']+["']/gi, '$1"[REDACTED]"')
    .replace(/(role\s+)["'][^"']+["']/gi, '$1"[REDACTED]"')
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[REDACTED JWT]")
    .slice(0, 500);
}

function isValidUserId(userId) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    userId || "",
  );
}

function maskEmail(email) {
  if (typeof email !== "string" || !email.includes("@")) {
    return email ? "[MASKED]" : null;
  }

  const [localPart, ...domainParts] = email.split("@");
  return `${localPart.slice(0, 1)}***@${domainParts.join("@")}`;
}

function maskInspectionEmails(rows) {
  return rows.map((row) => ({
    ...row,
    auth_users: (row.auth_users || []).map((user) => ({
      ...user,
      email: maskEmail(user.email),
    })),
    admin_profiles: (row.admin_profiles || []).map((profile) => ({
      ...profile,
      email: maskEmail(profile.email),
    })),
  }));
}

function queryForOperation(args) {
  if (operation === "health") {
    return {
      text: "select 1 as local_database_ready",
      values: [],
    };
  }

  if (operation === "inspect-admin-state") {
    return {
      text: `
        select
          (select count(*)::int from auth.users) as auth_user_count,
          (select count(*)::int from public.admin_profiles) as admin_profile_count,
          coalesce((
            select json_agg(
              json_build_object(
                'user_id', auth_user.id::text,
                'email', auth_user.email,
                'has_admin_profile', profile.user_id is not null,
                'role', profile.role::text,
                'is_active', profile.is_active
              )
              order by auth_user.email nulls last, auth_user.id
            )
            from auth.users as auth_user
            left join public.admin_profiles as profile
              on profile.user_id = auth_user.id
          ), '[]'::json) as auth_users,
          coalesce((
            select json_agg(
              json_build_object(
                'user_id', profile.user_id::text,
                'email', auth_user.email,
                'auth_user_exists', auth_user.id is not null,
                'role', profile.role::text,
                'is_active', profile.is_active
              )
              order by auth_user.email nulls last, profile.user_id
            )
            from public.admin_profiles as profile
            left join auth.users as auth_user
              on auth_user.id = profile.user_id
          ), '[]'::json) as admin_profiles
      `,
      values: [],
    };
  }

  if (operation === "profile-state" && isValidUserId(args.user_id)) {
    return {
      text: `
        select
          exists (
            select 1 from auth.users where id = $1::uuid
          ) as auth_user_exists,
          (
            select json_build_object(
              'user_id', profile.user_id::text,
              'role', profile.role::text,
              'is_active', profile.is_active
            )
            from public.admin_profiles as profile
            where profile.user_id = $1::uuid
          ) as profile
      `,
      values: [args.user_id],
    };
  }

  if (
    operation === "create-master-profile" &&
    isValidUserId(args.user_id) &&
    typeof args.display_name === "string" &&
    args.display_name.trim().length > 0
  ) {
    return {
      text: `
        insert into public.admin_profiles (
          user_id,
          role,
          is_active,
          display_name
        )
        values ($1::uuid, 'master_admin', true, $2)
        on conflict (user_id) do nothing
        returning user_id::text as user_id
      `,
      values: [args.user_id, args.display_name],
    };
  }

  throw localError(
    "LOCAL_DB_OPERATION_INVALID",
    "Unsupported local database operation or invalid arguments.",
  );
}

let client;

try {
  if (!connectionString) {
    throw localError(
      "LOCAL_DB_URL_MISSING",
      "Local DB_URL is unavailable. Run this helper through the provisioning script.",
    );
  }

  let databaseUrl;
  try {
    databaseUrl = new URL(connectionString);
  } catch {
    throw localError("LOCAL_DB_URL_INVALID", "Local DB_URL is not a valid PostgreSQL URL.");
  }
  if (
    !["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
    !["127.0.0.1", "localhost", "::1", "[::1]"].includes(databaseUrl.hostname) ||
    databaseUrl.port !== "54322"
  ) {
    throw localError(
      "LOCAL_DB_URL_NOT_LOCAL",
      "Database URL must target 127.0.0.1:54322 for the local Supabase database.",
    );
  }

  let args;
  try {
    args = JSON.parse(rawArguments);
  } catch {
    throw localError("LOCAL_DB_ARGUMENTS_INVALID", "Local database arguments are invalid.");
  }
  const query = queryForOperation(args);
  client = new pg.Client({
    connectionString,
    ssl: false,
    connectionTimeoutMillis: 5000,
    query_timeout: 5000,
    statement_timeout: 5000,
    application_name: "blacqvibes-local-admin-bootstrap",
  });

  await client.connect();
  const result = await client.query(query);
  const rows =
    operation === "inspect-admin-state"
      ? maskInspectionEmails(result.rows)
      : result.rows;
  process.stdout.write(`${JSON.stringify({ rows })}\n`);
} catch (error) {
  const code =
    typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
      ? error.code
      : "LOCAL_DB_ERROR";
  const safeMessages = {
    ECONNREFUSED: "Connection refused by local PostgreSQL.",
    ETIMEDOUT: "Timed out connecting to local PostgreSQL.",
    ENOTFOUND: "The local PostgreSQL host could not be resolved.",
    EHOSTUNREACH: "The local PostgreSQL host is unreachable.",
    ECONNRESET: "The local PostgreSQL connection was reset.",
    "28P01": "Local PostgreSQL rejected the supplied credentials.",
    "3D000": "The local PostgreSQL database was not found.",
  };
  fail(safeMessages[code] || sanitizeErrorMessage(error), code);
} finally {
  if (client) {
    try {
      await client.end();
    } catch {
      fail("Could not close the local PostgreSQL connection.", "LOCAL_DB_CLEANUP_ERROR");
    }
  }
}
