import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAdminAuth } from "./adminAuthContext";

function GateMessage({ title, message, action }) {
  return (
    <main className="admin-gate">
      <section className="admin-gate__card" aria-live="polite">
        <span className="admin-eyebrow">BLACQVIBES RADIO / ADMIN</span>
        <h1>{title}</h1>
        <p>{message}</p>
        {action}
      </section>
    </main>
  );
}

export function RequireAdmin() {
  const { status, error, retryAccess } = useAdminAuth();
  const location = useLocation();

  if (status === "loading") {
    return (
      <GateMessage
        title="Checking access"
        message="Verifying your administrator profile..."
      />
    );
  }
  if (status === "anonymous") {
    return <Navigate to="/admin/login" replace state={{ from: location }} />;
  }
  if (status === "denied") {
    return (
      <GateMessage
        title="Administrator access required"
        message="This signed-in account does not have an active administrator profile."
        action={
          <Link className="admin-button" to="/admin/login">
            Choose another account
          </Link>
        }
      />
    );
  }
  if (status === "error") {
    return (
      <GateMessage
        title="Could not verify access"
        message={error}
        action={
          <button className="admin-button" onClick={retryAccess} type="button">
            Retry
          </button>
        }
      />
    );
  }
  return <Outlet />;
}

export function AdminSectionGuard({
  children,
  masterOnly = false,
  section,
}) {
  const { profile, permissions } = useAdminAuth();
  const isMaster = profile?.role === "master_admin";
  const hasSectionAccess =
    isMaster || permissions.some((permission) => permission.section === section);

  if ((masterOnly && !isMaster) || (!masterOnly && !hasSectionAccess)) {
    return (
      <section className="admin-card admin-card--notice" role="status">
        <span className="admin-eyebrow">ACCESS RESTRICTED</span>
        <h2>This section is not available to your account.</h2>
        <p>Access is controlled by your administrator role and database permissions.</p>
      </section>
    );
  }
  return children;
}
