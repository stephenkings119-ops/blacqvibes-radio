import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAdminAuth } from "./adminAuthContext";
import "./admin-dashboard.css";

function getSafeReturnPath(location) {
  const pathname = location.state?.from?.pathname;
  return typeof pathname === "string" &&
    pathname.startsWith("/admin/") &&
    pathname !== "/admin/login"
    ? pathname
    : "/admin/dashboard";
}

export default function AdminLoginPage() {
  const { error: accessError, status, signIn, signOut } = useAdminAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  if (status === "authenticated") {
    return <Navigate to={getSafeReturnPath(location)} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
      navigate(getSafeReturnPath(location), { replace: true });
    } catch (signInError) {
      setError(signInError.message || "Sign-in failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    setError("");
    try {
      await signOut();
      setPassword("");
    } catch (signOutError) {
      setError(signOutError.message || "Could not sign out this account.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <main className="admin-login">
      <div className="admin-login__brand">
        <img
          alt="BlacqVibes Radio"
          className="admin-login__logo"
          decoding="async"
          height="841"
          sizes="80px"
          src="/logo-320.png"
          srcSet="/logo-320.png 320w, /logo.png 900w"
          width="900"
        />
        <span>
          <strong>BLACQVIBES</strong>
          <small>RADIO ADMIN</small>
        </span>
      </div>
      <section className="admin-login__panel">
        <span className="admin-eyebrow">SECURE ADMINISTRATION</span>
        <h1>Sign in</h1>
        <p className="admin-login__intro">
          Use your invited administrator account to continue.
        </p>

        {status === "loading" && (
          <p className="admin-inline-state" role="status">
            Checking the current session…
          </p>
        )}
        {status === "denied" && (
          <div className="admin-alert" role="alert">
            This account has no active administrator profile.
            <button
              className="admin-text-button"
              disabled={signingOut}
              onClick={handleSignOut}
              type="button"
            >
              {signingOut ? "Signing out…" : "Sign out and use another account"}
            </button>
          </div>
        )}
        {status === "error" && (
          <p className="admin-alert" role="alert">
            {accessError}
          </p>
        )}
        {error && <p className="admin-alert" role="alert">{error}</p>}

        <form className="admin-login__form" onSubmit={handleSubmit}>
          <label className="admin-field">
            <span>Email address</span>
            <input
              autoComplete="username"
              disabled={submitting}
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label className="admin-field">
            <span>Password</span>
            <input
              autoComplete="current-password"
              disabled={submitting}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          <button
            className="admin-button admin-button--full"
            disabled={submitting || status === "loading"}
            type="submit"
          >
            {submitting ? "Signing in…" : "Sign in securely"}
          </button>
        </form>
        <p className="admin-login__footnote">
          Administrator accounts are invitation-only. Public registration is disabled.
        </p>
      </section>
      <Link className="admin-login__back" to="/">
        ← Back to the public website
      </Link>
    </main>
  );
}
