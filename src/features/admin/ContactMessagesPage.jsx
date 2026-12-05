import { useEffect, useState } from "react";
import { useAdminAuth } from "./adminAuthContext";
import { getContactMessages, setContactMessageStatus } from "./contactMessageRepository";
import "./mix-news-management.css";
import "./contact-message-management.css";

const pageSize = 20;
const statuses = ["all", "new", "read", "replied", "archived"];

export default function ContactMessagesPage() {
  const { permissions, profile } = useAdminAuth();
  const isMaster = profile?.role === "master_admin";
  const can = (action) => isMaster || permissions.some((item) => item.section === "contact_messages" && [action, "manage"].includes(item.action));
  const [items, setItems] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [count, setCount] = useState(0);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  const currentPage = Math.min(page, pageCount);

  useEffect(() => {
    let active = true;
    getContactMessages({ page: currentPage, pageSize, search, status })
      .then((result) => {
        if (!active) return;
        setItems(result.items);
        setCount(result.totalCount);
      })
      .catch((loadError) => { if (active) setError(loadError.message || "Could not load contact messages."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentPage, reload, search, status]);

  async function changeStatus(item, nextStatus) {
    const required = nextStatus === "archived" || item.status === "archived" ? "archive" : "edit";
    if (!can(required)) return;
    setBusyId(item.id); setError(""); setNotice("");
    try {
      await setContactMessageStatus(item.id, nextStatus);
      setNotice(`Message marked ${nextStatus}.`);
      setLoading(true);
      setReload((value) => value + 1);
    } catch (changeError) {
      setError(changeError.message || "Could not update this message.");
    } finally { setBusyId(""); }
  }

  return (
    <section className="admin-page content-management">
      <div className="admin-page__heading">
        <div><span className="admin-eyebrow">INBOX / COMMUNITY</span><h1>Contact Messages</h1><p>Review and manage incoming messages. Messages expire after the retention period defined by the database.</p></div>
        <span className="admin-table-tag">contact_messages</span>
      </div>

      <div className="content-toolbar">
        <form className="content-search" onSubmit={(event) => { event.preventDefault(); setError(""); setLoading(true); setPage(1); setSearch(searchInput.trim()); if (search === searchInput.trim()) setReload((value) => value + 1); }}>
          <label className="admin-field"><span>SEARCH MESSAGES</span><input maxLength={120} onChange={(event) => setSearchInput(event.target.value)} placeholder="Name, email or message" value={searchInput} /></label>
          <button className="admin-button" type="submit">Search</button>
        </form>
        <label className="admin-field"><span>STATUS</span><select onChange={(event) => { setError(""); setLoading(true); setStatus(event.target.value); setPage(1); }} value={status}>{statuses.map((value) => <option key={value} value={value}>{value === "all" ? "All statuses" : value}</option>)}</select></label>
      </div>

      {error && <div className="admin-alert" role="alert">{error}<button className="admin-text-button" onClick={() => { setError(""); setLoading(true); setReload((value) => value + 1); }} type="button">Retry</button></div>}
      {notice && <p className="content-form__message" role="status">{notice}</p>}
      {loading ? <div className="admin-card content-state" role="status"><p>Loading contact messages…</p></div> : !error && items.length === 0 ? (
        <div className="admin-card content-state"><span className="admin-eyebrow">INBOX CLEAR</span><h2>No contact messages found.</h2><p>New messages submitted through the public contact form will appear here.</p></div>
      ) : !error && <>
        <p className="content-count">{count} message{count === 1 ? "" : "s"} · page {currentPage} of {pageCount}</p>
        <div className="content-grid">
          {items.map((item) => <article className="admin-card content-card contact-message-card" key={item.id}>
            <div className="content-card__body">
              <div className="content-card__top"><span className={`content-status content-status--${item.status}`}>{item.status}</span><time dateTime={item.submitted_at}>{new Date(item.submitted_at).toLocaleString()}</time></div>
              <h2>{item.sender_name}</h2>
              <p className="content-muted"><a href={`mailto:${encodeURIComponent(item.sender_email)}`}>{item.sender_email}</a> · {item.enquiry_type}</p>
              <details className="contact-message-details" onToggle={(event) => { if (event.currentTarget.open && item.status === "new" && can("edit")) void changeStatus(item, "read"); }}><summary>View message</summary><p>{item.message}</p><small>Expires {new Date(item.expires_at).toLocaleDateString()}</small></details>
              <div className="content-actions">
                {item.status === "new" && can("edit") && <button className="content-secondary" disabled={busyId === item.id} onClick={() => changeStatus(item, "read")} type="button">Mark read</button>}
                {item.status !== "replied" && item.status !== "archived" && can("edit") && <button className="content-secondary" disabled={busyId === item.id} onClick={() => changeStatus(item, "replied")} type="button">Mark replied</button>}
                {item.status !== "archived" && can("archive") && <button className="content-secondary" disabled={busyId === item.id} onClick={() => changeStatus(item, "archived")} type="button">Archive</button>}
                {item.status === "archived" && can("archive") && <button className="content-secondary" disabled={busyId === item.id} onClick={() => changeStatus(item, "new")} type="button">Restore</button>}
              </div>
            </div>
          </article>)}
        </div>
        <div className="content-pagination"><button className="content-secondary" disabled={currentPage <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }} type="button">Previous</button><span>Page {currentPage} of {pageCount}</span><button className="content-secondary" disabled={currentPage >= pageCount} onClick={() => { setLoading(true); setPage((value) => value + 1); }} type="button">Next</button></div>
      </>}
    </section>
  );
}
