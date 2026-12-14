import { useEffect, useState } from "react";
import { useAdminAuth } from "./adminAuthContext";
import {
  createHomepagePlacement,
  hasHomepagePermission,
  HOMEPAGE_SLOTS,
  listHomepageCandidates,
  listHomepagePlacements,
  moveHomepagePlacement,
  setHomepagePlacementActive,
  updateHomepagePlacement,
} from "./homepageManagementRepository";
import HomepageSettingsEditor from "./HomepageSettingsEditor";
import "./mix-news-management.css";
import "./homepage-management.css";

export default function HomepageManagementPage() {
  const { permissions, profile } = useAdminAuth();
  const can = (action) => hasHomepagePermission(profile, permissions, action);
  const [placements, setPlacements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [editor, setEditor] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [selectedContent, setSelectedContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    let active = true;
    listHomepagePlacements().then((result) => {
      if (active) { setPlacements(result); setError(""); }
    }).catch((loadError) => {
      if (active) setError(loadError.message || "Could not load homepage placements.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function openEditor(slot, placement = null) {
    setEditor({ slot, placement });
    setSelectedContent(placement?.contentId || "");
    setCandidates([]);
    setCandidatesLoading(true);
    setError("");
    try { setCandidates(await listHomepageCandidates(slot)); }
    catch (loadError) { setError(loadError.message || "Could not load eligible published content."); }
    finally { setCandidatesLoading(false); }
  }

  function refresh() {
    setLoading(true);
    setReload((value) => value + 1);
  }

  async function save(event) {
    event.preventDefault();
    if (!editor || !selectedContent) { setError("Choose published content for this homepage placement."); return; }
    const action = editor.placement ? "edit" : "create";
    if (!can(action)) { setError(`You do not have homepage.${action} permission.`); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      if (editor.placement) await updateHomepagePlacement(editor.placement.id, editor.slot, selectedContent);
      else await createHomepagePlacement(editor.slot, selectedContent, { placements });
      setNotice(editor.placement ? "Homepage placement updated." : "Homepage placement added.");
      setEditor(null);
      refresh();
    } catch (saveError) {
      setError(saveError.message || "Could not save the homepage placement.");
    } finally { setSaving(false); }
  }

  async function toggleActive(placement, nextActive) {
    if (!can("edit")) return;
    setBusyId(placement.id); setError(""); setNotice("");
    try {
      await setHomepagePlacementActive(placement, nextActive, { placements });
      setNotice(nextActive ? "Placement activated on the homepage." : "Placement removed from the public homepage.");
      refresh();
    } catch (changeError) {
      setError(changeError.message || "Could not update this placement.");
    } finally { setBusyId(""); }
  }

  async function move(placement, direction) {
    if (!can("edit")) return;
    setBusyId(placement.id); setError(""); setNotice("");
    try {
      const moved = await moveHomepagePlacement(placement, direction, { placements });
      if (moved) { setNotice("Homepage order updated."); refresh(); }
    } catch (moveError) {
      setError(moveError.message || "Could not change the homepage order.");
      setLoading(true);
      setReload((value) => value + 1);
    } finally { setBusyId(""); }
  }

  const activeCount = placements.filter((item) => item.isActive && item.isEligible).length;
  const availableCandidates = candidates.filter((item) => !placements.some((placement) =>
    placement.slot === editor?.slot && placement.isActive && placement.contentId === item.id &&
    placement.id !== editor?.placement?.id,
  ));

  return (
    <section className="admin-page content-management homepage-management">
      <div className="admin-page__heading">
        <div><span className="admin-eyebrow">SITE / FEATURED CONTENT</span><h1>Homepage Content</h1><p>Choose published station content for the homepage sections and arrange its display order.</p></div>
        <span className="admin-table-tag">homepage_featured_items</span>
      </div>

      {error && <div className="admin-alert" role="alert">{error}<button className="admin-text-button" onClick={() => { setError(""); refresh(); }} type="button">Retry / refresh</button></div>}
      {notice && <p className="content-form__message" role="status">{notice}</p>}

      <HomepageSettingsEditor canSave={can("edit") || can("create")} />

      <section aria-labelledby="homepage-preview-title" className="admin-card homepage-preview">
        <div className="homepage-preview__heading"><div><span className="admin-eyebrow">LIVE PLACEMENT PREVIEW</span><h2 id="homepage-preview-title">Homepage sections</h2><p>{activeCount} active placement{activeCount === 1 ? "" : "s"} currently selected.</p></div><span className="content-status content-status--published">DATABASE PREVIEW</span></div>
        {loading ? <p role="status">Loading placements…</p> : <div className="homepage-preview__grid">
          {HOMEPAGE_SLOTS.map((slot) => {
            const active = placements.filter((item) => item.slot === slot.value && item.isActive && item.isEligible).sort((a, b) => a.position - b.position);
            return <section className="homepage-preview__slot" key={slot.value}><h3>{slot.label}</h3>{active.length ? <ol>{active.map((item) => <li key={item.id}>{item.contentTitle}</li>)}</ol> : <p>No active placements.</p>}</section>;
          })}
        </div>}
      </section>

      {loading && placements.length === 0 ? <div className="admin-card content-state" role="status"><p>Loading homepage placements…</p></div> : !loading && !error && placements.length === 0 ? <div className="admin-card content-state"><span className="admin-eyebrow">EMPTY HOMEPAGE</span><h2>No featured placements yet.</h2><p>Add published shows, episodes, mixes or news articles to populate the existing homepage slots.</p></div> : <div className="homepage-slot-list">
        {HOMEPAGE_SLOTS.map((slot) => {
          const rows = placements.filter((item) => item.slot === slot.value).sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.position - b.position);
          const active = rows.filter((item) => item.isActive);
          return <section className="admin-card homepage-slot" key={slot.value}>
            <header className="homepage-slot__header"><div><span className="admin-eyebrow">HOMEPAGE SLOT</span><h2>{slot.label}</h2><p>{slot.value === "latest_podcasts" ? "Uses the existing episode relationship; podcast records themselves are not direct homepage placements." : `Featured content from ${slot.table}.`}</p></div>{can("create") && <button className="admin-button" onClick={() => void openEditor(slot.value)} type="button">Add placement</button>}</header>
            {rows.length === 0 ? <p className="homepage-slot__empty">Nothing assigned to this section.</p> : <ol className="homepage-placement-list">
              {rows.map((placement) => {
                const orderIndex = active.findIndex((item) => item.id === placement.id);
                return <li className={`homepage-placement${placement.isActive ? " is-active" : " is-inactive"}`} key={placement.id}>
                  <div className="homepage-placement__details"><span className={`content-status content-status--${placement.isActive ? "published" : "archived"}`}>{placement.isActive ? "ACTIVE" : "INACTIVE"}</span><strong>{placement.contentTitle}</strong><span className="content-muted">Content status: {placement.contentStatus} · position {placement.position}</span></div>
                  <div className="content-actions">
                    {can("edit") && placement.isActive && <><button aria-label={`Move ${placement.contentTitle} up`} className="content-secondary" disabled={orderIndex <= 0 || busyId === placement.id} onClick={() => void move(placement, "up")} type="button">Move up</button><button aria-label={`Move ${placement.contentTitle} down`} className="content-secondary" disabled={orderIndex === active.length - 1 || busyId === placement.id} onClick={() => void move(placement, "down")} type="button">Move down</button></>}
                    {can("edit") && <button className="content-secondary" disabled={busyId === placement.id} onClick={() => void openEditor(slot.value, placement)} type="button">Edit content</button>}
                    {can("edit") && <button className="content-secondary" disabled={busyId === placement.id} onClick={() => void toggleActive(placement, !placement.isActive)} type="button">{placement.isActive ? "Deactivate" : "Activate"}</button>}
                  </div>
                </li>;
              })}
            </ol>}
          </section>;
        })}
      </div>}

      {editor && <div className="content-editor__backdrop" role="presentation"><section aria-labelledby="homepage-editor-title" aria-modal="true" className="content-editor homepage-editor" role="dialog">
        <header className="content-editor__header"><div><span className="admin-eyebrow">{editor.placement ? "EDIT PLACEMENT" : "NEW PLACEMENT"}</span><h2 id="homepage-editor-title">{HOMEPAGE_SLOTS.find((item) => item.value === editor.slot)?.label}</h2></div><button aria-label="Close editor" className="content-close" onClick={() => setEditor(null)} type="button">×</button></header>
        <form className="content-form" onSubmit={save}>
          <label className="admin-field"><span>PUBLISHED CONTENT</span><select disabled={candidatesLoading || saving} onChange={(event) => setSelectedContent(event.target.value)} required value={selectedContent}><option value="">{candidatesLoading ? "Loading eligible content…" : "Choose an item"}</option>{availableCandidates.map((item) => <option key={item.id} value={item.id}>{item.title}{item.podcastTitle ? ` — ${item.podcastTitle}` : ""}</option>)}</select></label>
          <p className="content-form__note">Only records with published status, a publication time in the past and no archive timestamp are offered. Episodes must also belong to a published podcast.</p>
          {availableCandidates.length === 0 && !candidatesLoading && <p className="content-note">No eligible, unassigned published records are available for this section.</p>}
          <div className="content-form__actions"><button className="content-secondary" onClick={() => setEditor(null)} type="button">Cancel</button><button className="admin-button" disabled={saving || candidatesLoading || availableCandidates.length === 0 || !can(editor.placement ? "edit" : "create")} type="submit">{saving ? "Saving…" : "Save placement"}</button></div>
        </form>
      </section></div>}
    </section>
  );
}
