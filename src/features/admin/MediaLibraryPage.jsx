import { useEffect, useRef, useState } from "react";
import { useAdminAuth } from "./adminAuthContext";
import {
  canPublishMediaAsset,
  hasMediaPermission,
  listMediaAssets,
  MEDIA_PAGE_SIZE,
} from "./mediaLibraryRepository";
import {
  publishEpisodeAudio,
  uploadEpisodeAudio,
  validateEpisodeAudio,
} from "./podcastEpisodeMediaApi";
import {
  publishShowArtwork,
  uploadShowArtwork,
  validateShowArtwork,
} from "./showMediaApi";
import "./mix-news-management.css";
import "./media-library.css";

const kinds = ["all", "image", "audio"];
const statuses = ["all", "draft", "published", "archived"];

export default function MediaLibraryPage() {
  const { permissions, profile } = useAdminAuth();
  const can = (action) => hasMediaPermission(profile, permissions, action);
  const [items, setItems] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const [status, setStatus] = useState("all");
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [uploadKind, setUploadKind] = useState("image");
  const [file, setFile] = useState(null);
  const [altText, setAltText] = useState("");
  const [uploading, setUploading] = useState(false);
  const uploadKey = useRef("");
  const pageCount = Math.max(1, Math.ceil(count / MEDIA_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);

  useEffect(() => {
    let active = true;
    listMediaAssets({ page: currentPage, pageSize: MEDIA_PAGE_SIZE, search, kind, status })
      .then((result) => {
        if (active) { setItems(result.items); setCount(result.totalCount); setError(""); }
      })
      .catch((loadError) => { if (active) setError(loadError.message || "Could not load media assets."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentPage, kind, reload, search, status]);

  function refresh() {
    setLoading(true); setError(""); setReload((value) => value + 1);
  }

  async function submitUpload(event) {
    event.preventDefault();
    if (!can("create")) { setError("You do not have media.create permission."); return; }
    const validation = uploadKind === "image" ? validateShowArtwork(file) : validateEpisodeAudio(file);
    if (validation) { setError(validation); return; }
    setUploading(true); setError(""); setNotice("");
    try {
      const asset = uploadKind === "image"
        ? await uploadShowArtwork(file, altText, uploadKey.current || (uploadKey.current = crypto.randomUUID()))
        : await uploadEpisodeAudio(file, uploadKey.current || (uploadKey.current = crypto.randomUUID()));
      setNotice(`${asset.kind === "image" ? "Image" : "Audio"} uploaded to private draft storage.`);
      setFile(null); setAltText(""); uploadKey.current = "";
      const picker = document.getElementById("media-upload-file");
      if (picker) picker.value = "";
      setPage(1); refresh();
    } catch (uploadError) {
      setError(uploadError.message || "Media upload failed.");
    } finally { setUploading(false); }
  }

  async function publish(asset) {
    if (!can("publish")) { setError("You do not have media.publish permission."); return; }
    if (!canPublishMediaAsset(asset)) { setError("This asset is incomplete or does not match its private draft bucket and media type; it cannot be published."); return; }
    const confirmed = window.confirm(`Publish ${asset.filename}? This moves it to the public ${asset.media_kind === "image" ? "image" : "audio"} bucket, where the file can be accessed publicly.`);
    if (!confirmed) return;
    setBusyId(asset.id); setError(""); setNotice("");
    try {
      if (asset.media_kind === "image") await publishShowArtwork(asset.id);
      else await publishEpisodeAudio(asset.id);
      setNotice(`${asset.filename} published successfully.`);
      refresh();
    } catch (publishError) {
      setError(publishError.message || "Could not publish this asset.");
    } finally { setBusyId(""); }
  }

  const start = count === 0 ? 0 : (currentPage - 1) * MEDIA_PAGE_SIZE + 1;
  const end = Math.min(currentPage * MEDIA_PAGE_SIZE, count);

  return (
    <section className="admin-page content-management media-library">
      <header className="admin-page__heading">
        <div><span className="admin-eyebrow">ASSETS / STORAGE</span><h1>Media Library</h1><p>Review uploaded files, their publication state and the content records that reference them.</p></div>
        <span className="admin-table-tag">media_assets</span>
      </header>

      {notice && <div className="admin-alert content-success" role="status">{notice}</div>}
      {error && <div className="admin-alert" role="alert">{error}<button className="admin-text-button" onClick={refresh} type="button">Retry / refresh</button></div>}

      {can("create") && <section className="admin-card media-upload-panel" aria-labelledby="media-upload-title">
        <div><span className="admin-eyebrow">PRIVATE BY DEFAULT</span><h2 id="media-upload-title">Upload media</h2><p>New files are validated and stored in a private draft bucket. Publication requires separate permission and confirmation.</p></div>
        <form className="media-upload-form" onSubmit={submitUpload}>
          <label className="admin-field"><span>MEDIA TYPE</span><select disabled={uploading} onChange={(event) => { setUploadKind(event.target.value); setFile(null); uploadKey.current = ""; const picker = document.getElementById("media-upload-file"); if (picker) picker.value = ""; }} value={uploadKind}><option value="image">Image</option><option value="audio">Audio</option></select></label>
          <label className="admin-field"><span>FILE</span><input accept={uploadKind === "image" ? ".jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif" : ".mp3,.m4a,.mp4,.aac,.ogg,.wav,audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav"} disabled={uploading} id="media-upload-file" onChange={(event) => { const next = event.target.files?.[0] || null; setFile(next); uploadKey.current = next ? crypto.randomUUID() : ""; setError(""); }} type="file" /></label>
          {uploadKind === "image" && <label className="admin-field"><span>ALT TEXT (OPTIONAL)</span><input maxLength={500} onChange={(event) => setAltText(event.target.value)} value={altText} /></label>}
          <p className="content-note">{uploadKind === "image" ? "JPEG, PNG, WebP or AVIF · maximum 10 MiB" : "MP3, M4A/MP4, AAC, OGG or WAV · maximum 200 MiB"}</p>
          <button className="admin-button" disabled={uploading || !file} type="submit">{uploading ? "Uploading…" : "Upload as draft"}</button>
        </form>
      </section>}

      <div className="content-toolbar media-toolbar">
        <form className="content-search" onSubmit={(event) => { event.preventDefault(); setLoading(true); setError(""); setPage(1); setSearch(searchInput.trim()); if (search === searchInput.trim()) setReload((value) => value + 1); }}>
          <label className="admin-field"><span>SEARCH ASSETS</span><input maxLength={120} onChange={(event) => setSearchInput(event.target.value)} placeholder="Filename, MIME type or alt text" value={searchInput} /></label>
          <button className="admin-button" type="submit">Search</button>
        </form>
        <label className="admin-field"><span>TYPE</span><select onChange={(event) => { setKind(event.target.value); setPage(1); setLoading(true); }} value={kind}>{kinds.map((value) => <option key={value} value={value}>{value === "all" ? "All types" : value}</option>)}</select></label>
        <label className="admin-field"><span>STATUS</span><select onChange={(event) => { setStatus(event.target.value); setPage(1); setLoading(true); }} value={status}>{statuses.map((value) => <option key={value} value={value}>{value === "all" ? "All statuses" : value}</option>)}</select></label>
        <button className="content-secondary" disabled={loading} onClick={refresh} type="button">Refresh</button>
      </div>

      {loading ? <div className="admin-card content-state" role="status">Loading media assets…</div> : error ? null : items.length === 0 ? <div className="admin-card content-state" role="status"><span className="admin-eyebrow">MEDIA LIBRARY</span><h2>{count ? "No assets on this page." : "No media assets found."}</h2><p>{search || kind !== "all" || status !== "all" ? "Try another search or filter." : "Uploaded images and audio will appear here."}</p></div> : <>
        <p className="content-count">Showing {start}–{end} of {count} assets</p>
        <div className="media-asset-grid">
          {items.map((asset) => <article className="admin-card media-asset-card" key={asset.id}>
            <div className="media-asset-card__preview">{asset.media_kind === "image" && asset.public_url ? <img alt={asset.alt_text || asset.filename} loading="lazy" src={asset.public_url} /> : <span aria-hidden="true">{asset.media_kind === "audio" ? "♫" : "▧"}</span>}</div>
            <div className="media-asset-card__body">
              <div className="content-card__top"><span className={`content-status content-status--${asset.status}`}>{asset.status}</span><code>{asset.media_kind}</code></div>
              <h2 title={asset.filename}>{asset.filename}</h2>
              <dl className="content-meta"><div><dt>Type</dt><dd>{asset.mime_type}</dd></div><div><dt>Size</dt><dd>{formatBytes(asset.size_bytes)}</dd></div><div><dt>Uploaded</dt><dd><time dateTime={asset.created_at}>{new Date(asset.created_at).toLocaleString()}</time></dd></div><div><dt>Bucket</dt><dd>{asset.bucket_id}</dd></div></dl>
              {asset.alt_text && <p className="content-muted">Alt text: {asset.alt_text}</p>}
              {asset.status === "draft" && !canPublishMediaAsset(asset) && <p className="media-publish-note">Cannot publish: draft bucket, media type, or file metadata is not eligible.</p>}
              {asset.status === "draft" && canPublishMediaAsset(asset) && can("publish") && <button className="admin-button" disabled={busyId === asset.id} onClick={() => void publish(asset)} type="button">{busyId === asset.id ? "Publishing…" : "Publish asset"}</button>}
              <details className="media-references"><summary>Content references ({asset.references.length})</summary>{asset.references.length ? <ul>{asset.references.map((reference) => <li key={`${reference.section}-${reference.recordId}-${reference.assetId}`}><span>{reference.section}</span><strong>{reference.title}</strong><small>{reference.status}</small></li>)}</ul> : <p>No references are visible to your current section permissions.</p>}</details>
            </div>
          </article>)}
        </div>
        <nav aria-label="Media asset pages" className="content-pagination"><button className="content-secondary" disabled={currentPage <= 1} onClick={() => { setLoading(true); setPage((value) => value - 1); }} type="button">Previous</button><span>Page {currentPage} of {pageCount}</span><button className="content-secondary" disabled={currentPage >= pageCount} onClick={() => { setLoading(true); setPage((value) => value + 1); }} type="button">Next</button></nav>
      </>}
    </section>
  );
}

function formatBytes(value) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
}
