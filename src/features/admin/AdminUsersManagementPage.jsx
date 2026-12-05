import { useEffect, useMemo, useState } from "react";
import { useAdminAuth } from "./adminAuthContext";
import {
  grantAdminPermission,
  inviteAdminUser,
  listAdminUsers,
  revokeAdminPermission,
  updateAdminProfile,
} from "./adminUsersApi.js";
import "./admin-users-management.css";

export default function AdminUsersManagementPage() {
  const { profile } = useAdminAuth();
  const [items, setItems] = useState([]);
  const [permissionCatalog, setPermissionCatalog] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");

  useEffect(() => {
    let active = true;
    listAdminUsers().then((result) => {
      if (!active) return;
      setItems(result.items || []);
      setPermissionCatalog(result.permissionCatalog || []);
      setSelectedId((current) => result.items?.some((item) => item.user_id === current) ? current : "");
    }).catch((requestError) => {
      if (active) setError(requestError.message || "Could not load administrator accounts.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  const filtered = useMemo(() => items.filter((item) => {
    const matchesSearch = `${item.email} ${item.display_name || ""}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesStatus = statusFilter === "all" || (statusFilter === "active" ? item.is_active : !item.is_active);
    return matchesSearch && matchesStatus;
  }), [items, search, statusFilter]);
  const selected = items.find((item) => item.user_id === selectedId);

  async function perform(operation, successMessage) {
    setBusy(true); setError(""); setNotice("");
    try {
      await operation();
      setNotice(successMessage);
      setLoading(true);
      setReload((value) => value + 1);
    } catch (requestError) {
      setError(requestError.message || "The administrator change could not be saved.");
    } finally { setBusy(false); }
  }

  function submitInvite(event) {
    event.preventDefault();
    void perform(async () => {
      await inviteAdminUser({ email, display_name: displayName });
      setEmail(""); setDisplayName("");
    }, "Supabase accepted the invitation request. Email delivery is not independently confirmed; verify Auth email delivery. The account starts as Normal Admin with no section permissions assigned.");
  }

  const assigned = new Set((selected?.permissions || []).map(({ section, action }) => `${section}:${action}`));

  return (
    <section className="admin-page admin-users-management">
      <header className="admin-page__heading"><div><span className="admin-eyebrow">ACCESS / ADMINISTRATION</span><h1>Admin Users</h1><p>Invite administrators and manage their account status and section permissions.</p></div><span className="admin-table-tag">admin_profiles · admin_permissions</span></header>
      {error && <p className="admin-alert" role="alert">{error}</p>}
      {notice && <p className="admin-users-notice" role="status">{notice}</p>}

      <section className="admin-card admin-users-invite">
        <div><span className="admin-eyebrow">NEW ACCOUNT</span><h2>Invite an administrator</h2><p>Supabase handles the invitation email. New accounts always start as Normal Admin with no section permissions.</p></div>
        <form onSubmit={submitInvite}>
          <label className="admin-field"><span>EMAIL ADDRESS</span><input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></label>
          <label className="admin-field"><span>DISPLAY NAME</span><input autoComplete="name" maxLength={120} onChange={(event) => setDisplayName(event.target.value)} value={displayName} /></label>
          <button className="admin-button" disabled={busy || profile?.role !== "master_admin"} type="submit">{busy ? "Working…" : "Send invitation"}</button>
        </form>
      </section>

      <div className="admin-users-toolbar">
        <label className="admin-field"><span>SEARCH ADMINS</span><input onChange={(event) => setSearch(event.target.value)} placeholder="Email or display name" value={search} /></label>
        <label className="admin-field"><span>ACCOUNT STATUS</span><select onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}><option value="all">All accounts</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        <button className="admin-button admin-button--secondary" disabled={loading || busy} onClick={() => { setError(""); setLoading(true); setReload((value) => value + 1); }} type="button">Refresh list</button>
      </div>

      {loading ? <div className="admin-card" role="status">Loading administrator accounts…</div> : filtered.length === 0 ? <div className="admin-card admin-users-empty"><h2>{items.length ? "No matching administrators" : "No administrator profiles found"}</h2><p>{items.length ? "Adjust the search or status filter." : "Invited accounts appear here after their admin profile is provisioned."}</p></div> : <div className="admin-users-grid">
        <section className="admin-card admin-users-list" aria-label="Administrator accounts">
          {filtered.map((item) => <button className={`admin-users-row${selectedId === item.user_id ? " is-selected" : ""}`} key={item.user_id} onClick={() => setSelectedId(item.user_id)} type="button"><span className="admin-users-row__main"><strong>{item.display_name || item.email}</strong><small>{item.email}</small></span><span className="admin-users-row__tags"><span>{item.role === "master_admin" ? "MASTER ADMIN" : "NORMAL ADMIN"}</span><span className={item.is_active ? "is-active" : "is-inactive"}>{item.is_active ? "ACTIVE" : "INACTIVE"}</span></span></button>)}
        </section>
        <section className="admin-card admin-users-detail">
          {!selected ? <div className="admin-users-empty"><h2>Select an administrator</h2><p>Choose an account to view and manage supported permissions.</p></div> : <>
            <span className="admin-eyebrow">ACCOUNT DETAILS</span><h2>{selected.display_name || selected.email}</h2><p className="admin-users-email">{selected.email}</p><p><span className="admin-users-role">{selected.role === "master_admin" ? "MASTER ADMIN" : "NORMAL ADMIN"}</span> · {selected.is_active ? "Active" : "Inactive"}</p>
            {selected.display_name !== undefined && <form className="admin-users-profile-form" onSubmit={(event) => { event.preventDefault(); const value = new FormData(event.currentTarget).get("display_name"); void perform(() => updateAdminProfile(selected.user_id, { display_name: value }), "Display name updated."); }}><label className="admin-field"><span>DISPLAY NAME</span><input defaultValue={selected.display_name || ""} key={`${selected.user_id}:${selected.display_name}`} maxLength={120} name="display_name" /></label><button className="admin-button admin-button--secondary" disabled={busy} type="submit">Save name</button></form>}
            <button className={`admin-button ${selected.is_active ? "admin-button--secondary" : ""}`} disabled={busy || (selected.user_id === profile?.user_id && selected.is_active)} onClick={() => void perform(() => updateAdminProfile(selected.user_id, { is_active: !selected.is_active }), selected.is_active ? "Administrator access deactivated." : "Administrator access activated.")} type="button">{selected.is_active ? "Deactivate access" : "Activate access"}</button>
            {selected.role === "normal_admin" && <div className="admin-users-permissions"><span className="admin-eyebrow">GRANULAR ACCESS</span><h3>Section permissions</h3><p>Only schema-supported permissions enforced by the current authorization policies are offered here.</p><div className="admin-users-permission-list">{permissionCatalog.map(({ section, action }) => { const key = `${section}:${action}`; const checked = assigned.has(key); return <label className="admin-users-permission" key={key}><span><strong>{section.replaceAll("_", " ")}</strong><small>{action}</small></span><input aria-label={`${section} ${action} permission`} checked={checked} disabled={busy} onChange={() => void perform(() => checked ? revokeAdminPermission(selected.user_id, { section, action }) : grantAdminPermission(selected.user_id, { section, action }), `Permission ${checked ? "revoked" : "granted"}.`)} type="checkbox" /></label>; })}</div></div>}
            {selected.role === "master_admin" && <p className="admin-users-protected">Master Admin access is protected and cannot be changed through Normal Admin permissions.</p>}
          </>}
        </section>
      </div>}
    </section>
  );
}
