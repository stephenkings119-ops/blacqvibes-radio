import { useEffect, useState } from "react";
import { getAvailablePresenters } from "./showManagementRepository";
import { useAdminAuth } from "./adminAuthContext";
import {
  createPodcast,
  listPodcasts,
  podcastSlugExists,
  transitionPodcastStatus,
  updatePodcast,
} from "./podcastManagementRepository";
import {
  getShowArtworkUrl,
  publishShowArtwork,
  uploadShowArtwork,
  validateShowArtwork,
} from "./showMediaApi";
import "./podcast-management.css";

const pageSize = 15;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default function PodcastManagementPage() {
  const { permissions, profile } = useAdminAuth();
  const isMaster = profile?.role === "master_admin";
  const hasPermission = (action, section = "podcasts") =>
    isMaster ||
    permissions.some(
      (permission) =>
        permission.section === section &&
        (permission.action === action || permission.action === "manage"),
    );
  const canCreate = hasPermission("create");
  const canEdit = hasPermission("edit");
  const canPublish = hasPermission("publish");
  const canArchive = hasPermission("archive");
  const canUploadArtwork = hasPermission("create", "media");
  const canPublishArtwork = hasPermission("publish", "media");

  const [podcasts, setPodcasts] = useState([]);
  const [presenters, setPresenters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [presentersLoading, setPresentersLoading] = useState(true);
  const [error, setError] = useState("");
  const [presenterError, setPresenterError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [editor, setEditor] = useState(null);
  const [busyPodcastId, setBusyPodcastId] = useState("");
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(page, pageCount);

  useEffect(() => {
    let active = true;
    async function loadPodcasts() {
      setLoading(true);
      setError("");
      try {
        const result = await listPodcasts({
          page: currentPage,
          pageSize,
          search,
          status: statusFilter,
        });
        if (active) {
          setPodcasts(result.items);
          setTotalCount(result.totalCount);
        }
      } catch (loadError) {
        if (active) setError(errorMessage(loadError, "Could not load podcasts."));
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadPodcasts();
    return () => {
      active = false;
    };
  }, [currentPage, reloadKey, search, statusFilter]);

  useEffect(() => {
    let active = true;
    async function loadPresenters() {
      setPresentersLoading(true);
      setPresenterError("");
      try {
        const result = await getAvailablePresenters();
        if (active) setPresenters(result);
      } catch (loadError) {
        if (active) {
          setPresenterError(
            errorMessage(loadError, "Could not load available presenters."),
          );
        }
      } finally {
        if (active) setPresentersLoading(false);
      }
    }
    void loadPresenters();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  function refresh() {
    setReloadKey((current) => current + 1);
  }

  function submitSearch(event) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  function changeStatusFilter(value) {
    setPage(1);
    setStatusFilter(value);
  }

  function handleSaved(message) {
    setEditor(null);
    setNotice(message);
    setActionError("");
    setPage(1);
    refresh();
  }

  async function handleStatusChange(podcast, nextStatus) {
    const requiredPermission =
      nextStatus === "archived" || podcast.status === "archived"
        ? "archive"
        : "publish";
    if (!hasPermission(requiredPermission)) return;
    if (
      nextStatus === "archived" &&
      !window.confirm(`Archive “${podcast.title}”? It will no longer be publicly listed.`)
    ) {
      return;
    }
    if (nextStatus === "published") {
      if (podcast.presenterId && !isPresenterPublishable(podcast.presenter)) {
        setActionError("Assign a published presenter before publishing this podcast.");
        return;
      }
      if (podcast.artworkAssetId && podcast.artworkStatus !== "published") {
        setActionError("Publish the attached artwork before publishing this podcast.");
        return;
      }
    }

    setBusyPodcastId(podcast.id);
    setActionError("");
    setNotice("");
    try {
      await transitionPodcastStatus(podcast.id, nextStatus);
      setNotice(statusMessage(nextStatus));
      refresh();
    } catch (statusError) {
      setActionError(errorMessage(statusError, "Could not update podcast status."));
    } finally {
      setBusyPodcastId("");
    }
  }

  async function handleArtworkPublish(podcast) {
    if (
      !canPublishArtwork ||
      !podcast.artworkAssetId ||
      podcast.artworkStatus === "published"
    ) {
      return;
    }
    setBusyPodcastId(podcast.id);
    setActionError("");
    setNotice("");
    try {
      await publishShowArtwork(podcast.artworkAssetId);
      setNotice("Podcast artwork published to the public image bucket.");
      refresh();
    } catch (publishError) {
      setActionError(
        errorMessage(publishError, "Could not publish podcast artwork."),
      );
    } finally {
      setBusyPodcastId("");
    }
  }

  return (
    <section className="admin-page podcast-management">
      <div className="admin-page__heading">
        <div>
          <span className="admin-eyebrow">CONTENT / MANAGEMENT</span>
          <h1>Podcasts</h1>
          <p>Manage podcast details, presenters, artwork and publication.</p>
        </div>
        {canCreate && (
          <button
            className="admin-button"
            onClick={() => {
              setNotice("");
              setEditor({ podcast: null });
            }}
            type="button"
          >
            Create podcast
          </button>
        )}
      </div>

      {notice && <div className="admin-alert podcast-success" role="status">{notice}</div>}
      {actionError && <div className="admin-alert" role="alert">{actionError}</div>}

      <div className="podcast-toolbar">
        <form className="podcast-search" onSubmit={submitSearch}>
          <label className="admin-field" htmlFor="podcast-search">
            <span>Search podcast titles</span>
            <input
              id="podcast-search"
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Enter a podcast title"
              value={searchInput}
            />
          </label>
          <button className="admin-button" type="submit">Search</button>
        </form>
        <label className="admin-field podcast-filter">
          <span>Podcast status</span>
          <select
            onChange={(event) => changeStatusFilter(event.target.value)}
            value={statusFilter}
          >
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <button className="podcast-refresh" disabled={loading} onClick={refresh} type="button">
          Refresh
        </button>
      </div>

      {presenterError && (
        <div className="admin-alert" role="alert">
          <span>{presenterError}</span>
          <button className="admin-text-button" onClick={refresh} type="button">Retry</button>
        </div>
      )}

      {error ? (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button className="admin-text-button" onClick={refresh} type="button">Retry</button>
        </div>
      ) : loading ? (
        <div className="admin-card podcast-state" aria-live="polite">Loading podcasts…</div>
      ) : podcasts.length === 0 ? (
        <div className="admin-card podcast-state" role="status">
          <span className="admin-eyebrow">PODCAST DIRECTORY</span>
          <h2>{totalCount === 0 ? "No podcasts found." : "No podcasts on this page."}</h2>
          <p>
            {search || statusFilter !== "all"
              ? "Try changing the search or status filter."
              : canCreate
                ? "Create a podcast to begin. New podcasts are saved as drafts."
                : "Podcasts will appear here when available to your account."}
          </p>
        </div>
      ) : (
        <>
          <div className="podcast-count" aria-live="polite">
            {totalCount} {totalCount === 1 ? "podcast" : "podcasts"}
          </div>
          <div className="podcast-grid">
            {podcasts.map((podcast) => (
              <PodcastCard
                busy={busyPodcastId === podcast.id}
                canArchive={canArchive}
                canEdit={canEdit}
                canPublish={canPublish}
                canPublishArtwork={canPublishArtwork}
                key={podcast.id}
                onArtworkPublish={() => void handleArtworkPublish(podcast)}
                onEdit={() => {
                  setNotice("");
                  setEditor({ podcast });
                }}
                onStatusChange={(status) => void handleStatusChange(podcast, status)}
                podcast={podcast}
              />
            ))}
          </div>
          {pageCount > 1 && (
            <nav aria-label="Podcast pages" className="podcast-pagination">
              <button
                className="podcast-refresh"
                disabled={currentPage <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                type="button"
              >
                Previous
              </button>
              <span>Page {currentPage} of {pageCount}</span>
              <button
                className="podcast-refresh"
                disabled={currentPage >= pageCount || loading}
                onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                type="button"
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}

      {editor && (
        <PodcastEditor
          canCreate={canCreate}
          canEdit={canEdit}
          canPublishArtwork={canPublishArtwork}
          canUploadArtwork={canUploadArtwork}
          key={editor.podcast?.id ?? "new-podcast"}
          onCancel={() => setEditor(null)}
          onMediaUpdated={refresh}
          onSaved={handleSaved}
          podcast={editor.podcast}
          presenters={presenters}
          presentersLoading={presentersLoading}
        />
      )}
    </section>
  );
}

function PodcastCard({ podcast, busy, canEdit, canPublish, canArchive, canPublishArtwork, onEdit, onStatusChange, onArtworkPublish }) {
  const presenterCanPublish =
    !podcast.presenterId || isPresenterPublishable(podcast.presenter);
  const artworkCanPublish =
    !podcast.artworkAssetId || podcast.artworkStatus === "published";

  return (
    <article className="admin-card podcast-card">
      <div className="podcast-card__artwork">
        {podcast.artworkUrl ? (
          <img
            alt={podcast.artworkAlt || `${podcast.title} artwork`}
            src={podcast.artworkUrl}
          />
        ) : (
          <span>No public artwork</span>
        )}
      </div>
      <div className="podcast-card__body">
        <div className="podcast-card__topline">
          <span className={`podcast-status podcast-status--${podcast.status}`}>
            {podcast.status}
          </span>
          <span className="podcast-card__slug">/{podcast.slug}</span>
        </div>
        <h2>{podcast.title}</h2>
        <p className="podcast-card__description">
          {podcast.description || "No description provided."}
        </p>
        <dl className="podcast-card__metadata">
          <div>
            <dt>Presenter</dt>
            <dd>
              {podcast.presenter?.name || "Not assigned"}
              {podcast.presenterId && !isPresenterPublishable(podcast.presenter)
                ? " · not publishable"
                : ""}
            </dd>
          </div>
          <div>
            <dt>Artwork</dt>
            <dd>{podcast.artworkAssetId ? podcast.artworkStatus || "unavailable" : "Not attached"}</dd>
          </div>
          <div>
            <dt>Updated</dt>
            <dd>{formatDate(podcast.updatedAt)}</dd>
          </div>
        </dl>
        <div className="podcast-card__actions">
          {canEdit && <button className="admin-button" onClick={onEdit} type="button">Edit</button>}
          {podcast.artworkAssetId && podcast.artworkStatus !== "published" && canPublishArtwork && (
            <button className="podcast-secondary" disabled={busy} onClick={onArtworkPublish} type="button">
              Publish artwork
            </button>
          )}
          {podcast.status === "draft" && canPublish && (
            <button
              className="podcast-secondary"
              disabled={busy || !presenterCanPublish || !artworkCanPublish}
              onClick={() => onStatusChange("published")}
              title={!presenterCanPublish ? "The assigned presenter must be published first." : !artworkCanPublish ? "Publish the attached artwork first." : undefined}
              type="button"
            >
              Publish
            </button>
          )}
          {podcast.status === "published" && canPublish && (
            <button className="podcast-secondary" disabled={busy} onClick={() => onStatusChange("draft")} type="button">
              Unpublish
            </button>
          )}
          {podcast.status === "archived" && canArchive && (
            <button className="podcast-secondary" disabled={busy} onClick={() => onStatusChange("draft")} type="button">
              Restore to draft
            </button>
          )}
          {podcast.status !== "archived" && canArchive && (
            <button className="podcast-secondary" disabled={busy} onClick={() => onStatusChange("archived")} type="button">
              Archive
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function PodcastEditor({ podcast, presenters, presentersLoading, canCreate, canEdit, canUploadArtwork, canPublishArtwork, onCancel, onSaved, onMediaUpdated }) {
  const isEditing = Boolean(podcast);
  const [values, setValues] = useState(() => ({
    title: podcast?.title ?? "",
    slug: podcast?.slug ?? "",
    description: podcast?.description ?? "",
    presenterId: podcast?.presenterId ?? "",
    artworkAssetId: podcast?.artworkAssetId ?? "",
    artworkAlt: podcast?.artworkAlt ?? "",
  }));
  const [artworkFile, setArtworkFile] = useState(null);
  const [uploadKey, setUploadKey] = useState("");
  const [uploadedArtwork, setUploadedArtwork] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [publishingArtwork, setPublishingArtwork] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const presenterOptions = presenters.some((item) => item.id === values.presenterId)
    ? presenters
    : podcast?.presenter
      ? [...presenters, podcast.presenter]
      : presenters;
  const artworkStatus = uploadedArtwork?.status ?? podcast?.artworkStatus;
  const newPrivateArtworkOnPublishedPodcast =
    podcast?.status === "published" &&
    values.artworkAssetId !== podcast.artworkAssetId &&
    artworkStatus !== "published";
  const artworkPreviewUrl =
    getShowArtworkUrl(uploadedArtwork) || podcast?.artworkUrl || null;

  function changeValue(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function changeTitle(value) {
    setValues((current) => ({
      ...current,
      title: value,
      ...(current.slug === slugify(current.title) ? { slug: slugify(value) } : {}),
    }));
  }

  async function handleArtworkUpload() {
    const validationMessage = validateShowArtwork(artworkFile);
    if (validationMessage) {
      setUploadError(validationMessage);
      return;
    }
    if (!canUploadArtwork) {
      setUploadError("Your account does not have permission to upload media.");
      return;
    }
    setUploading(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const key = uploadKey || crypto.randomUUID();
      setUploadKey(key);
      const asset = await uploadShowArtwork(artworkFile, values.artworkAlt, key);
      setUploadedArtwork(asset);
      changeValue("artworkAssetId", asset.id);
      setUploadMessage(`Artwork uploaded as ${asset.status} media. Save the podcast to attach it.`);
      onMediaUpdated();
    } catch (uploadFailure) {
      setUploadError(errorMessage(uploadFailure, "Could not upload podcast artwork."));
    } finally {
      setUploading(false);
    }
  }

  async function handleArtworkPublish() {
    if (!uploadedArtwork?.id || !canPublishArtwork) return;
    setPublishingArtwork(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const published = await publishShowArtwork(uploadedArtwork.id);
      setUploadedArtwork(published);
      setUploadMessage("Artwork published. Save the podcast to attach it.");
      onMediaUpdated();
    } catch (publishFailure) {
      setUploadError(errorMessage(publishFailure, "Could not publish podcast artwork."));
    } finally {
      setPublishingArtwork(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (!(isEditing ? canEdit : canCreate)) {
      setError("Your account does not have permission to save podcast details.");
      return;
    }
    const title = values.title.trim();
    const slug = values.slug.trim();
    if (!title || title.length > 200) {
      setError("Enter a podcast title between 1 and 200 characters.");
      return;
    }
    if (!slugPattern.test(slug)) {
      setError("Use a lowercase URL slug with letters, numbers and single hyphens.");
      return;
    }
    if (newPrivateArtworkOnPublishedPodcast) {
      setError("Publish replacement artwork or return the podcast to draft before saving it.");
      return;
    }
    const selectedPresenterId = values.presenterId || null;
    if (
      podcast?.status === "published" &&
      selectedPresenterId &&
      !isPresenterPublishable(presenterOptions.find((item) => item.id === selectedPresenterId))
    ) {
      setError("A published podcast must reference a published, active presenter.");
      return;
    }

    const payload = {
      title,
      slug,
      description: values.description.trim() || null,
      presenter_id: selectedPresenterId,
      artwork_asset_id: values.artworkAssetId || null,
    };
    setSaving(true);
    try {
      if (await podcastSlugExists(slug, podcast?.id ?? null)) {
        setError("That podcast slug is already in use.");
        return;
      }
      const saved = isEditing
        ? await updatePodcast(podcast.id, payload)
        : await createPodcast(payload);
      onSaved(isEditing ? `“${saved.title}” saved.` : `“${saved.title}” created as a draft.`);
    } catch (saveFailure) {
      setError(errorMessage(saveFailure, "Could not save the podcast."));
    } finally {
      setSaving(false);
    }
  }

  const canSave = isEditing ? canEdit : canCreate;

  return (
    <div className="podcast-editor__backdrop">
      <section aria-labelledby="podcast-editor-title" aria-modal="true" className="podcast-editor" role="dialog">
        <header className="podcast-editor__header">
          <div>
            <span className="admin-eyebrow">PODCASTS / MANAGEMENT</span>
            <h2 id="podcast-editor-title">{isEditing ? "Edit podcast" : "Create podcast"}</h2>
          </div>
          <button
            aria-label="Close podcast editor"
            className="podcast-editor__close"
            disabled={saving || uploading || publishingArtwork}
            onClick={onCancel}
            type="button"
          >
            ×
          </button>
        </header>
        {error && <div className="admin-alert" role="alert">{error}</div>}
        <form className="podcast-editor__form" onSubmit={(event) => void handleSubmit(event)}>
          <label className="admin-field">
            <span>Podcast title</span>
            <input maxLength="200" onChange={(event) => changeTitle(event.target.value)} required value={values.title} />
          </label>
          <label className="admin-field">
            <span>URL slug</span>
            <input
              onChange={(event) => changeValue("slug", slugify(event.target.value))}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              required
              value={values.slug}
            />
            <small>Lowercase letters and numbers separated by single hyphens.</small>
          </label>
          <label className="admin-field">
            <span>Presenter</span>
            <select
              disabled={presentersLoading || !canSave}
              onChange={(event) => changeValue("presenterId", event.target.value)}
              value={values.presenterId}
            >
              <option value="">No presenter assigned</option>
              {presenterOptions.map((presenter) => (
                <option key={presenter.id} value={presenter.id}>
                  {presenter.name}{isPresenterPublishable(presenter) ? "" : ` · ${presenter.status || "unavailable"} (not publishable)`}
                </option>
              ))}
            </select>
            <small>New assignments are limited to published, active presenters.</small>
          </label>
          <label className="admin-field">
            <span>Description</span>
            <textarea onChange={(event) => changeValue("description", event.target.value)} rows="5" value={values.description} />
          </label>
          <fieldset className="podcast-editor__media">
            <legend>Podcast artwork</legend>
            {artworkPreviewUrl && (
              <img
                alt={values.artworkAlt || `${values.title || "Podcast"} artwork`}
                className="podcast-editor__preview"
                src={artworkPreviewUrl}
              />
            )}
            <p>
              {values.artworkAssetId ? `Attached media asset: ${values.artworkAssetId}` : "No artwork attached."}
              {artworkStatus ? ` Status: ${artworkStatus}.` : ""}
            </p>
            <label className="admin-field">
              <span>Alt text for a new artwork upload</span>
              <input
                disabled={!canUploadArtwork}
                maxLength="500"
                onChange={(event) => changeValue("artworkAlt", event.target.value)}
                value={values.artworkAlt}
              />
              <small>Existing artwork alt text is retained; this value is sent only with a new upload.</small>
            </label>
            {canUploadArtwork && (
              <label className="admin-field">
                <span>Upload artwork (JPEG, PNG, WebP or AVIF; up to 10 MiB)</span>
                <input
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  disabled={uploading || publishingArtwork}
                  onChange={(event) => {
                    setArtworkFile(event.target.files?.[0] ?? null);
                    setUploadKey("");
                    setUploadError("");
                    setUploadMessage("");
                  }}
                  type="file"
                />
              </label>
            )}
            {canUploadArtwork && (
              <button className="podcast-secondary" disabled={!artworkFile || uploading || publishingArtwork} onClick={() => void handleArtworkUpload()} type="button">
                {uploading ? "Uploading…" : "Upload artwork"}
              </button>
            )}
            {uploadedArtwork?.status === "draft" && canPublishArtwork && (
              <button className="podcast-secondary" disabled={uploading || publishingArtwork} onClick={() => void handleArtworkPublish()} type="button">
                {publishingArtwork ? "Publishing artwork…" : "Publish artwork asset"}
              </button>
            )}
            {uploadError && <p className="podcast-editor__error" role="alert">{uploadError}</p>}
            {uploadMessage && <p className="podcast-editor__message" role="status">{uploadMessage}</p>}
            {!canUploadArtwork && <p>Your account does not have media upload permission.</p>}
          </fieldset>
          <div className="podcast-editor__actions">
            <button className="podcast-secondary" disabled={saving || uploading || publishingArtwork} onClick={onCancel} type="button">Cancel</button>
            <button className="admin-button" disabled={!canSave || saving || uploading || publishingArtwork || newPrivateArtworkOnPublishedPodcast} type="submit">
              {saving ? "Saving…" : "Save podcast"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function isPresenterPublishable(presenter) {
  return Boolean(
    presenter?.status === "published" &&
      !presenter.archivedAt &&
      presenter.publishedAt &&
      new Date(presenter.publishedAt).valueOf() <= Date.now(),
  );
}

function slugify(value) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "—" : date.toLocaleDateString();
}

function statusMessage(status) {
  if (status === "published") return "Podcast published and publicly available.";
  if (status === "archived") return "Podcast archived and removed from public listings.";
  return "Podcast returned to draft and is no longer publicly available.";
}

function errorMessage(error, fallback) {
  return error instanceof Error && error.message ? error.message : fallback;
}
