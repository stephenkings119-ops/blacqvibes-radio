import { useEffect, useState } from "react";
import { useAdminAuth } from "./adminAuthContext";
import {
  createMix,
  deleteMix,
  listMixGenres,
  listMixes,
  mixSlugExists,
  transitionMixStatus,
  updateMix,
} from "./mixManagementRepository";
import {
  getShowArtworkUrl,
  publishShowArtwork,
  uploadShowArtwork,
  validateShowArtwork,
} from "./showMediaApi";
import {
  publishEpisodeAudio,
  uploadEpisodeAudio,
  validateEpisodeAudio,
} from "./podcastEpisodeMediaApi";
import "./mix-news-management.css";

const pageSize = 12;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default function MixManagementPage() {
  const { permissions, profile } = useAdminAuth();
  const can = (action, section = "mixes") =>
    profile?.role === "master_admin" ||
    permissions.some((item) => item.section === section && [action, "manage"].includes(item.action));
  const [items, setItems] = useState([]);
  const [genres, setGenres] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [genre, setGenre] = useState("all");
  const [page, setPage] = useState(1);
  const [count, setCount] = useState(0);
  const [editor, setEditor] = useState(null);
  const [busyId, setBusyId] = useState("");
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  const currentPage = Math.min(page, pageCount);

  useEffect(() => {
    let active = true;
    Promise.all([
      listMixes({ page: currentPage, pageSize, search, status, genre }),
      listMixGenres(),
    ]).then(([result, availableGenres]) => {
      if (!active) return;
      setItems(result.items);
      setCount(result.totalCount);
      setGenres(availableGenres);
    }).catch((loadError) => {
      if (active) setError(errorMessage(loadError, "Could not load mixes."));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [currentPage, genre, reload, search, status]);

  function refresh() { setLoading(true); setError(""); setReload((value) => value + 1); }
  function submitSearch(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setPage(1);
    setSearch(searchInput.trim());
  }

  async function changeStatus(mix, nextStatus) {
    const action = nextStatus === "archived" || mix.status === "archived" ? "archive" : "publish";
    if (!can(action)) return;
    if (nextStatus === "archived" && !window.confirm(`Archive “${mix.title}”?`)) return;
    if (nextStatus === "published") {
      if (!mix.audioAssetId || mix.audioStatus !== "published" || mix.audioBucket !== "published-audio") {
        setActionError("Attach and publish the mix audio before publishing this mix.");
        return;
      }
      if (mix.artworkAssetId && mix.artworkStatus !== "published") {
        setActionError("Publish the attached artwork before publishing this mix.");
        return;
      }
    }
    setBusyId(mix.id); setActionError(""); setNotice("");
    try {
      await transitionMixStatus(mix.id, nextStatus);
      setNotice(statusMessage(nextStatus));
      refresh();
    } catch (changeError) {
      setActionError(errorMessage(changeError, "Could not update mix status."));
    } finally { setBusyId(""); }
  }

  async function deleteMixAction(mix) {
    if (!can("manage")) return;
    if (
      !window.confirm(
        `Permanently delete “${mix.title}”? This removes the mix and its associated artwork/audio. This cannot be undone.`,
      )
    ) {
      return;
    }
    setBusyId(mix.id); setActionError(""); setNotice("");
    try {
      await deleteMix(mix.id);
      setNotice(`“${mix.title}” was permanently deleted.`);
      refresh();
    } catch (deleteError) {
      setActionError(errorMessage(deleteError, "Could not delete mix."));
    } finally { setBusyId(""); }
  }

  async function publishAsset(mix, type) {
    const assetId = type === "audio" ? mix.audioAssetId : mix.artworkAssetId;
    if (!assetId || !can("publish", "media")) return;
    setBusyId(mix.id); setActionError(""); setNotice("");
    try {
      if (type === "audio") await publishEpisodeAudio(assetId);
      else await publishShowArtwork(assetId);
      setNotice(`Mix ${type} published.`);
      refresh();
    } catch (publishError) {
      setActionError(errorMessage(publishError, `Could not publish mix ${type}.`));
    } finally { setBusyId(""); }
  }

  function saved(message) {
    setEditor(null); setNotice(message); setActionError(""); setPage(1); refresh();
  }

  return (
    <section className="admin-page content-management mix-management">
      <header className="admin-page__heading">
        <div><span className="admin-eyebrow">CONTENT / MANAGEMENT</span><h1>Mixes</h1><p>Manage DJ mixes, release dates, audio and artwork.</p></div>
        {can("create") && <button className="admin-button" onClick={() => setEditor({ mix: null })} type="button">Create mix</button>}
      </header>
      {notice && <div className="admin-alert content-success" role="status">{notice}</div>}
      {actionError && <div className="admin-alert" role="alert">{actionError}</div>}

      <div className="content-toolbar">
        <form className="content-search" onSubmit={submitSearch}>
        <label className="admin-field" htmlFor="mix-search"><span>Search mix titles</span><input id="mix-search" onChange={(event) => setSearchInput(event.target.value)} value={searchInput} /></label>
          <button className="admin-button" type="submit">Search</button>
        </form>
        <label className="admin-field"><span>Status</span><select onChange={(event) => { setLoading(true); setError(""); setPage(1); setStatus(event.target.value); }} value={status}><option value="all">All statuses</option><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label>
        <label className="admin-field"><span>Genre</span><select onChange={(event) => { setLoading(true); setError(""); setPage(1); setGenre(event.target.value); }} value={genre}><option value="all">All genres</option>{genres.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <button className="content-secondary" disabled={loading} onClick={refresh} type="button">Refresh</button>
      </div>

      {error ? <div className="admin-alert" role="alert">{error} <button className="admin-text-button" onClick={refresh} type="button">Retry</button></div> : loading ? <div className="admin-card content-state" aria-live="polite">Loading mixes…</div> : items.length === 0 ? <div className="admin-card content-state" role="status"><span className="admin-eyebrow">MIX LIBRARY</span><h2>{count ? "No mixes on this page." : "No mixes found."}</h2><p>{search || genre !== "all" || status !== "all" ? "Try another search or filter." : "Create a mix to begin. New mixes are saved as drafts."}</p></div> : <>
        <p className="content-count">{count} {count === 1 ? "mix" : "mixes"}</p>
        <div className="content-grid">{items.map((mix) => <article className="admin-card content-card" key={mix.id}>
          <div className="content-card__image">{mix.artworkUrl ? <img alt="" src={mix.artworkUrl} /> : <span>NO ARTWORK</span>}</div>
          <div className="content-card__body">
            <div className="content-card__top"><span className={`content-status content-status--${mix.status}`}>{mix.status}</span><code>{mix.slug}</code></div>
            <h2>{mix.title}</h2><p className="content-muted">{mix.djName}{mix.genre ? ` · ${mix.genre}` : ""}</p>
            {mix.description && <p className="content-description">{mix.description}</p>}
            <dl className="content-meta"><div><dt>Audio</dt><dd>{mix.audioStatus ?? "Not attached"}</dd></div><div><dt>Release</dt><dd>{mix.releasedAt || "On publication"}</dd></div></dl>
            <div className="content-actions">
              {can("edit") && <button className="content-secondary" onClick={() => setEditor({ mix })} type="button">Edit</button>}
              {can("publish", "media") && mix.audioAssetId && mix.audioStatus === "draft" && <button className="content-secondary" disabled={busyId === mix.id} onClick={() => publishAsset(mix, "audio")} type="button">Publish audio</button>}
              {can("publish", "media") && mix.artworkAssetId && mix.artworkStatus === "draft" && <button className="content-secondary" disabled={busyId === mix.id} onClick={() => publishAsset(mix, "artwork")} type="button">Publish artwork</button>}
              {mix.status === "draft" && can("publish") && <button className="admin-button" disabled={busyId === mix.id} onClick={() => changeStatus(mix, "published")} type="button">Publish</button>}
              {mix.status === "published" && can("publish") && <button className="content-secondary" disabled={busyId === mix.id} onClick={() => changeStatus(mix, "draft")} type="button">Unpublish</button>}
              {mix.status !== "archived" && can("archive") && <button className="content-secondary" disabled={busyId === mix.id} onClick={() => changeStatus(mix, "archived")} type="button">Archive</button>}
              {mix.status === "archived" && can("archive") && <button className="content-secondary" disabled={busyId === mix.id} onClick={() => changeStatus(mix, "draft")} type="button">Restore</button>}
              {can("manage") && <button className="content-secondary content-secondary--delete" disabled={busyId === mix.id} onClick={() => deleteMixAction(mix)} type="button">Delete permanently</button>}
            </div>
          </div>
        </article>)}</div>
        <Pagination page={currentPage} pageCount={pageCount} onChange={(value) => { setLoading(true); setPage(value); }} />
      </>}
      {editor && <MixEditor mix={editor.mix} canCreate={can("create")} canEdit={can("edit")} canUpload={can("create", "media")} canPublishMedia={can("publish", "media")} onCancel={() => setEditor(null)} onSaved={saved} />}
    </section>
  );
}

function MixEditor({ mix, canCreate, canEdit, canUpload, canPublishMedia, onCancel, onSaved }) {
  const [values, setValues] = useState(() => ({
    title: mix?.title ?? "", slug: mix?.slug ?? "", djName: mix?.djName ?? "",
    description: mix?.description ?? "", genre: mix?.genre ?? "",
    releasedAt: mix?.releasedAt ?? "", duration: mix?.durationSeconds?.toString() ?? "",
    audioId: mix?.audioAssetId ?? "", artworkId: mix?.artworkAssetId ?? "",
  }));
  const [slugEdited, setSlugEdited] = useState(Boolean(mix));
  const [audio, setAudio] = useState(mix ? { status: mix.audioStatus, bucket: mix.audioBucket } : null);
  const [artwork, setArtwork] = useState(mix ? { status: mix.artworkStatus, bucket: mix.artworkUrl ? "published-images" : "draft-images" } : null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const editable = mix ? canEdit : canCreate;

  function change(field, value) {
    setValues((current) => {
      const next = { ...current, [field]: value };
      if (field === "title" && !slugEdited) next.slug = slugify(value);
      return next;
    });
  }

  async function upload(file, kind) {
    const validation = kind === "audio" ? validateEpisodeAudio(file) : validateShowArtwork(file);
    if (validation) { setError(validation); return; }
    if (!canUpload) { setError("You do not have permission to upload media."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const asset = kind === "audio"
        ? await uploadEpisodeAudio(file, uploadKey())
        : await uploadShowArtwork(file, `${values.title || "Mix"} artwork`, uploadKey());
      if (kind === "audio") { change("audioId", asset.id); setAudio(asset); }
      else { change("artworkId", asset.id); setArtwork(asset); }
      setMessage(`${kind === "audio" ? "Audio" : "Artwork"} uploaded as private draft media.`);
    } catch (uploadError) { setError(errorMessage(uploadError, "Media upload failed.")); }
    finally { setBusy(false); }
  }

  async function publishMedia(kind) {
    if (!canPublishMedia) { setError("You do not have permission to publish media."); return; }
    const id = kind === "audio" ? values.audioId : values.artworkId;
    if (!id) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const asset = kind === "audio" ? await publishEpisodeAudio(id) : await publishShowArtwork(id);
      if (kind === "audio") setAudio(asset); else setArtwork(asset);
      setMessage(`${kind === "audio" ? "Audio" : "Artwork"} published.`);
    } catch (publishError) { setError(errorMessage(publishError, "Could not publish media.")); }
    finally { setBusy(false); }
  }

  async function submit(event) {
    event.preventDefault(); setError(""); setMessage("");
    const title = values.title.trim(); const djName = values.djName.trim(); const slug = values.slug.trim();
    if (!title || title.length > 200) return setError("Title is required and must be 200 characters or fewer.");
    if (!djName || djName.length > 160) return setError("DJ name is required and must be 160 characters or fewer.");
    if (!slugPattern.test(slug)) return setError("Use a lowercase URL slug with letters, numbers and single hyphens.");
    if (values.duration && (!/^\d+$/.test(values.duration) || Number(values.duration) > 2147483647)) return setError("Duration must be a whole number within the supported range.");
    if (values.releasedAt && !/^\d{4}-\d{2}-\d{2}$/.test(values.releasedAt)) return setError("Enter a valid release date.");
    if (mix?.status === "published" && (!values.audioId || audio?.status !== "published" || audio?.bucket !== "published-audio")) return setError("A published mix must keep published audio. Unpublish it before replacing or removing audio.");
    if (mix?.status === "published" && values.artworkId && artwork?.status !== "published") return setError("Publish replacement artwork or unpublish this mix before saving.");
    setBusy(true);
    try {
      if (await mixSlugExists(slug, mix?.id ?? null)) return setError("That mix slug is already in use.");
      const payload = {
        title, slug, dj_name: djName, description: values.description.trim() || null,
        genre: values.genre.trim() || null, released_at: values.releasedAt || null,
        duration_seconds: values.duration ? Number(values.duration) : null,
        audio_asset_id: values.audioId || null, artwork_asset_id: values.artworkId || null,
      };
      const result = mix ? await updateMix(mix.id, payload) : await createMix(payload);
      onSaved(mix ? `“${result.title}” saved.` : `“${result.title}” created as a draft.`);
    } catch (saveError) { setError(errorMessage(saveError, "Could not save mix.")); }
    finally { setBusy(false); }
  }

  const artworkPreview = artwork?.status === "published" && artwork.bucket === "published-images"
    ? getShowArtworkUrl({ id: values.artworkId, path: artwork.path, bucket: artwork.bucket, kind: "image", status: artwork.status })
    : mix?.artworkUrl;

  return <div className="content-editor__backdrop"><section aria-labelledby="mix-editor-title" aria-modal="true" className="content-editor" role="dialog">
    <header className="content-editor__header"><div><span className="admin-eyebrow">MIX DETAILS</span><h2 id="mix-editor-title">{mix ? "Edit mix" : "Create mix"}</h2></div><button aria-label="Close" className="content-close" onClick={onCancel} type="button">×</button></header>
    <form className="content-form" onSubmit={submit}>
      <div className="content-fields">
        <label className="admin-field"><span>Title</span><input disabled={!editable || busy} maxLength={200} onChange={(e) => change("title", e.target.value)} required value={values.title} /></label>
        <label className="admin-field"><span>Slug</span><input disabled={!editable || busy} onChange={(e) => { setSlugEdited(true); change("slug", e.target.value); }} required value={values.slug} /></label>
        <label className="admin-field"><span>DJ name</span><input disabled={!editable || busy} maxLength={160} onChange={(e) => change("djName", e.target.value)} required value={values.djName} /></label>
        <label className="admin-field"><span>Genre</span><input disabled={!editable || busy} onChange={(e) => change("genre", e.target.value)} value={values.genre} /></label>
        <label className="admin-field"><span>Public release date</span><input disabled={!editable || busy} onChange={(e) => change("releasedAt", e.target.value)} type="date" value={values.releasedAt} /><small>A future Africa/Nairobi date keeps a published mix out of public listings until that date.</small></label>
        <label className="admin-field"><span>Duration (seconds)</span><input disabled={!editable || busy} min="0" onChange={(e) => change("duration", e.target.value)} step="1" type="number" value={values.duration} /></label>
        <label className="admin-field content-fields__wide"><span>Description</span><textarea disabled={!editable || busy} onChange={(e) => change("description", e.target.value)} rows="4" value={values.description} /></label>
      </div>
      <MediaField label="Mix audio" accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav" assetId={values.audioId} busy={busy} canUpload={canUpload} canPublish={canPublishMedia && audio?.status === "draft"} media={audio} onFile={(file) => upload(file, "audio")} onPublish={() => publishMedia("audio")} />
      <MediaField label="Artwork" accept="image/jpeg,image/png,image/webp,image/avif" assetId={values.artworkId} busy={busy} canUpload={canUpload} canPublish={canPublishMedia && artwork?.status === "draft"} media={artwork} preview={artworkPreview} onFile={(file) => upload(file, "artwork")} onPublish={() => publishMedia("artwork")} />
      {error && <p className="content-form__error" role="alert">{error}</p>}{message && <p className="content-form__message" role="status">{message}</p>}
      <p className="content-form__note">Publishing requires published audio. A future release date schedules public visibility; the schema has no separate scheduled status.</p>
      <footer className="content-form__actions"><button className="content-secondary" disabled={busy} onClick={onCancel} type="button">Cancel</button><button className="admin-button" disabled={!editable || busy} type="submit">{busy ? "Saving…" : "Save draft"}</button></footer>
    </form>
  </section></div>;
}

function MediaField({ label, accept, assetId, busy, canUpload, canPublish, media, preview, onFile, onPublish }) {
  return <fieldset className="content-media"><legend>{label}</legend>
    {assetId ? <p>Asset {assetId} · {media?.status || "attached"} {media?.bucket ? `· ${media.bucket}` : ""}</p> : <p>No {label.toLowerCase()} attached.</p>}
    {preview && <img className="content-preview" alt={`${label} preview`} src={preview} />}
    <label className="admin-field"><span>Upload {label.toLowerCase()}</span><input accept={accept} disabled={!canUpload || busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) onFile(file); event.target.value = ""; }} type="file" /></label>
    {canPublish && <button className="content-secondary" disabled={busy} onClick={onPublish} type="button">Publish {label.toLowerCase()}</button>}
    {!canUpload && <small>You do not have the media.create permission.</small>}
  </fieldset>;
}

function Pagination({ page, pageCount, onChange }) {
  return <nav aria-label="Mix pages" className="content-pagination"><button className="content-secondary" disabled={page <= 1} onClick={() => onChange(page - 1)} type="button">Previous</button><span>Page {page} of {pageCount}</span><button className="content-secondary" disabled={page >= pageCount} onClick={() => onChange(page + 1)} type="button">Next</button></nav>;
}

function slugify(value) { return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
function uploadKey() { return `mix-${crypto.randomUUID()}`; }
function errorMessage(error, fallback) { return typeof error?.message === "string" && error.message.trim() ? error.message : fallback; }
function statusMessage(status) { return status === "archived" ? "Mix archived." : status === "draft" ? "Mix returned to drafts." : "Mix published."; }
