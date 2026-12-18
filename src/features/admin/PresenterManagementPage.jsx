import { useEffect, useState } from "react";
import { useAdminAuth } from "./adminAuthContext";
import {
  createPresenter,
  deletePresenter,
  getPresenterShowChoices,
  listPresenters,
  presenterSlugExists,
  savePresenterShowAssignments,
  transitionPresenterStatus,
  updatePresenter,
} from "./presenterManagementRepository";
import {
  getShowArtworkUrl,
  publishShowArtwork,
  uploadShowArtwork,
  validateShowArtwork,
} from "./showMediaApi";
import "./presenter-management.css";

const pageSize = 15;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default function PresenterManagementPage() {
  const { permissions, profile } = useAdminAuth();
  const isMaster = profile?.role === "master_admin";
  const hasPermission = (section, action) =>
    isMaster ||
    permissions.some(
      (permission) =>
        permission.section === section &&
        (permission.action === action || permission.action === "manage"),
    );
  const canCreate = hasPermission("presenters", "create");
  const canEdit = hasPermission("presenters", "edit");
  const canPublish = hasPermission("presenters", "publish");
  const canArchive = hasPermission("presenters", "archive");
  const canDelete = hasPermission("manage", "presenters");
  const canUploadPortrait = hasPermission("media", "create");
  const canPublishPortrait = hasPermission("media", "publish");
  const canAssignShows = hasPermission("shows", "edit");

  const [presenters, setPresenters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [editor, setEditor] = useState(null);
  const [assignmentEditor, setAssignmentEditor] = useState(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyPresenterId, setBusyPresenterId] = useState("");

  useEffect(() => {
    let active = true;
    async function loadPresenters() {
      setLoading(true);
      setError("");
      try {
        const result = await listPresenters({
          page,
          pageSize,
          search,
          status: statusFilter,
        });
        if (active) {
          setPresenters(result.items);
          setTotalCount(result.totalCount);
        }
      } catch (loadError) {
        if (active) {
          setError(getErrorMessage(loadError, "Could not load presenters."));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadPresenters();
    return () => {
      active = false;
    };
  }, [page, reloadKey, search, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  useEffect(() => {
    if (!loading && page > pageCount) setPage(pageCount);
  }, [loading, page, pageCount]);

  const editorKey = editor?.presenter?.id ?? "new-presenter";
  function refresh() {
    setReloadKey((key) => key + 1);
  }

  function submitSearch(event) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  function handleSaved(message) {
    setEditor(null);
    setNotice(message);
    setActionError("");
    setPage(1);
    refresh();
  }

  async function handleStatusChange(presenter, nextStatus) {
    const requiredPermission =
      nextStatus === "archived" || presenter.status === "archived"
        ? "archive"
        : "publish";
    if (!hasPermission("presenters", requiredPermission)) return;
    if (
      nextStatus === "archived" &&
      !window.confirm(
        `Archive ${presenter.name}? Associated show records will remain unchanged.`,
      )
    ) {
      return;
    }

    setBusyPresenterId(presenter.id);
    setActionError("");
    setNotice("");
    try {
      await transitionPresenterStatus(presenter.id, nextStatus);
      setNotice(presenterStatusMessage(nextStatus));
      refresh();
    } catch (statusError) {
      setActionError(
        getErrorMessage(statusError, "Could not update presenter status."),
      );
    } finally {
      setBusyPresenterId("");
    }
  }

  async function handleDeletePresenter(presenter) {
    if (!canDelete) return;
    if (
      !window.confirm(
        `Permanently delete “${presenter.name}”? This removes the presenter and its portrait. Associated shows remain unchanged. This cannot be undone.`,
      )
    ) {
      return;
    }
    setBusyPresenterId(presenter.id);
    setActionError("");
    setNotice("");
    try {
      await deletePresenter(presenter.id);
      setNotice(`“${presenter.name}” was permanently deleted.`);
      refresh();
    } catch (deleteError) {
      setActionError(
        getErrorMessage(deleteError, "Could not delete presenter."),
      );
    } finally {
      setBusyPresenterId("");
    }
  }

  async function handlePortraitPublish(presenter) {
    if (!canPublishPortrait || !presenter.artworkAssetId) return;
    setBusyPresenterId(presenter.id);
    setActionError("");
    setNotice("");
    try {
      await publishShowArtwork(presenter.artworkAssetId);
      setNotice("Presenter photo published.");
      refresh();
    } catch (publishError) {
      setActionError(
        getErrorMessage(publishError, "Could not publish presenter photo."),
      );
    } finally {
      setBusyPresenterId("");
    }
  }

  async function handleAssignmentSave({ presenterId, selectedShowIds, showChoices }) {
    setActionError("");
    setNotice("");
    try {
      const { failures, updatedCount } = await savePresenterShowAssignments({
        presenterId,
        selectedShowIds,
        showChoices,
      });
      if (failures.length) {
        setActionError(
          `Saved ${updatedCount} show assignment${updatedCount === 1 ? "" : "s"}; ${failures.length} could not be updated: ${failures
            .map((failure) => `${failure.showTitle}: ${failure.message}`)
            .join("; ")}`,
        );
        setAssignmentEditor(null);
        return true;
      }
      setAssignmentEditor(null);
      setNotice(
        updatedCount
          ? `Updated ${updatedCount} show assignment${updatedCount === 1 ? "" : "s"}.`
          : "Show assignments are unchanged.",
      );
      refresh();
      return true;
    } catch (assignmentError) {
      setActionError(
        getErrorMessage(assignmentError, "Could not update show assignments."),
      );
      setAssignmentEditor(null);
      return true;
    }
  }

  return (
    <section className="admin-page presenter-management">
      <div className="admin-page__heading">
        <div>
          <span className="admin-eyebrow">CONTENT / MANAGEMENT</span>
          <h1>Presenters</h1>
          <p>Manage presenter profiles and their show assignments.</p>
        </div>
        {canCreate && (
          <button
            className="admin-button"
            onClick={() => {
              setNotice("");
              setEditor({ presenter: null });
            }}
            type="button"
          >
            Create presenter
          </button>
        )}
      </div>

      {notice && (
        <div className="admin-alert presenter-management__success" role="status">
          {notice}
        </div>
      )}
      {actionError && (
        <div className="admin-alert" role="alert">
          {actionError}
        </div>
      )}

      <div className="presenter-management__toolbar">
        <form className="presenter-management__search" onSubmit={submitSearch}>
          <label className="admin-field" htmlFor="presenter-search">
            <span>Search presenter names</span>
            <input
              id="presenter-search"
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Enter a presenter name"
              value={searchInput}
            />
          </label>
          <button className="admin-button" type="submit">
            Search
          </button>
        </form>
        <label className="admin-field presenter-management__status-filter">
          <span>Presenter status</span>
          <select
            onChange={(event) => {
              setPage(1);
              setStatusFilter(event.target.value);
            }}
            value={statusFilter}
          >
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <button
          className="presenter-management__secondary-action"
          disabled={loading}
          onClick={refresh}
          type="button"
        >
          Refresh
        </button>
      </div>

      {error ? (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button className="admin-text-button" onClick={refresh} type="button">
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="admin-card presenter-management__state" aria-live="polite">
          Loading presenters…
        </div>
      ) : presenters.length === 0 ? (
        <div className="admin-card presenter-management__state" role="status">
          <span className="admin-eyebrow">PRESENTER DIRECTORY</span>
          <h2>No presenters found.</h2>
          <p>
            {search || statusFilter !== "all"
              ? "Try changing the search or status filter."
              : canCreate
                ? "Create a presenter profile to begin. New profiles are saved as drafts."
                : "Presenter profiles will appear here when available to your account."}
          </p>
        </div>
      ) : (
        <>
          <div className="presenter-management__count" aria-live="polite">
            {totalCount} {totalCount === 1 ? "presenter" : "presenters"}
          </div>
          <div className="presenter-management__grid">
            {presenters.map((presenter) => (
              <PresenterCard
                busy={busyPresenterId === presenter.id}
                canArchive={canArchive}
                canAssignShows={canAssignShows}
                canDelete={canDelete}
                canEdit={canEdit}
                canPublish={canPublish}
                canPublishPortrait={canPublishPortrait}
                key={presenter.id}
                onArtworkPublish={() => void handlePortraitPublish(presenter)}
                onAssignments={() => setAssignmentEditor({ presenter })}
                onDelete={() => void handleDeletePresenter(presenter)}
                onEdit={() => {
                  setNotice("");
                  setEditor({ presenter });
                }}
                onStatusChange={(nextStatus) =>
                  void handleStatusChange(presenter, nextStatus)
                }
                presenter={presenter}
              />
            ))}
          </div>
          {pageCount > 1 && (
            <nav
              aria-label="Presenter directory pages"
              className="presenter-management__pagination"
            >
              <button
                className="presenter-management__secondary-action"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                type="button"
              >
                Previous
              </button>
              <span>
                Page {page} of {pageCount}
              </span>
              <button
                className="presenter-management__secondary-action"
                disabled={page >= pageCount || loading}
                onClick={() =>
                  setPage((current) => Math.min(pageCount, current + 1))
                }
                type="button"
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}

      {editor && (
        <PresenterEditor
          canCreate={canCreate}
          canEdit={canEdit}
          canPublishPortrait={canPublishPortrait}
          canUploadPortrait={canUploadPortrait}
          key={editorKey}
          onCancel={() => setEditor(null)}
          onSaved={handleSaved}
          presenter={editor.presenter}
        />
      )}

      {assignmentEditor && (
        <ShowAssignmentEditor
          key={assignmentEditor.presenter.id}
          onCancel={() => setAssignmentEditor(null)}
          onSave={handleAssignmentSave}
          presenter={assignmentEditor.presenter}
        />
      )}
    </section>
  );
}

function PresenterCard({
  busy,
  canArchive,
  canAssignShows,
  canDelete,
  canEdit,
  canPublish,
  canPublishPortrait,
  onArtworkPublish,
  onAssignments,
  onDelete,
  onEdit,
  onStatusChange,
  presenter,
}) {
  return (
    <article className="admin-card presenter-card">
      <div className="presenter-card__portrait">
        {presenter.artworkUrl ? (
          <img
            alt={presenter.artworkAlt || `${presenter.name} portrait`}
            src={presenter.artworkUrl}
          />
        ) : (
          <span>No public portrait</span>
        )}
      </div>
      <div className="presenter-card__body">
        <div className="presenter-card__title-row">
          <div>
            <span className={`presenter-status presenter-status--${presenter.status}`}>
              {presenter.status}
            </span>
            <h2>{presenter.name}</h2>
          </div>
          <span className="presenter-card__slug">/{presenter.slug}</span>
        </div>
        <p className="presenter-card__bio">
          {presenter.bio || "No biography provided."}
        </p>
        <div className="presenter-card__shows">
          <span>Associated shows</span>
          {presenter.shows.length ? (
            <ul>
              {presenter.shows.map((show) => (
                <li key={show.id}>
                  <span>{show.title}</span>
                  <small>{show.status}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p>No associated shows visible to this account.</p>
          )}
        </div>
        <div className="presenter-card__actions">
          {canEdit && (
            <button className="admin-button" onClick={onEdit} type="button">
              Edit profile
            </button>
          )}
          {canAssignShows && (
            <button
              className="presenter-management__secondary-action"
              onClick={onAssignments}
              type="button"
            >
              Manage show assignments
            </button>
          )}
          {presenter.status === "draft" &&
            presenter.artworkStatus === "draft" &&
            canPublishPortrait && (
              <button
                className="presenter-management__secondary-action"
                disabled={busy}
                onClick={onArtworkPublish}
                type="button"
              >
                Publish portrait
              </button>
            )}
          {presenter.artworkStatus === "draft" && !canPublishPortrait && (
            <p className="presenter-card__permission-note">
              This photo is private. Media publish permission is required before
              the presenter profile can be published.
            </p>
          )}
          {presenter.status === "draft" && canPublish && (
            <button
              className="presenter-management__secondary-action"
              disabled={busy || presenter.artworkStatus === "draft"}
              onClick={() => onStatusChange("published")}
              type="button"
            >
              Publish
            </button>
          )}
          {presenter.status === "published" && canPublish && (
            <button
              className="presenter-management__secondary-action"
              disabled={busy}
              onClick={() => onStatusChange("draft")}
              type="button"
            >
              Unpublish
            </button>
          )}
          {presenter.status === "archived" && canArchive && (
            <button
              className="presenter-management__secondary-action"
              disabled={busy}
              onClick={() => onStatusChange("draft")}
              type="button"
            >
              Restore to draft
            </button>
          )}
          {presenter.status !== "archived" && canArchive && (
            <button
              className="presenter-management__secondary-action"
              disabled={busy}
              onClick={() => onStatusChange("archived")}
              type="button"
            >
              Archive
            </button>
          )}
          {canDelete && (
            <button
              className="presenter-management__secondary-action presenter-management__delete"
              disabled={busy}
              onClick={() => onDelete(presenter)}
              type="button"
            >
              Delete permanently
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function PresenterEditor({
  canCreate,
  canEdit,
  canPublishPortrait,
  canUploadPortrait,
  onCancel,
  onSaved,
  presenter,
}) {
  const isEditing = Boolean(presenter);
  const [values, setValues] = useState(() => ({
    name: presenter?.name ?? "",
    slug: presenter?.slug ?? "",
    bio: presenter?.bio ?? "",
    artworkAssetId: presenter?.artworkAssetId ?? "",
    artworkAlt: presenter?.artworkAlt ?? "",
    featuredRank:
      presenter?.featuredRank === null || presenter?.featuredRank === undefined
        ? ""
        : String(presenter.featuredRank),
  }));
  const [file, setFile] = useState(null);
  const [uploadKey, setUploadKey] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [uploadedAsset, setUploadedAsset] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [publishingPhoto, setPublishingPhoto] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const portraitUrl =
    previewUrl ||
    getShowArtworkUrl(uploadedAsset) ||
    (!values.artworkAssetId || uploadedAsset ? null : presenter?.artworkUrl || null);
  const portraitIsPublished = uploadedAsset
    ? uploadedAsset.status === "published" &&
      uploadedAsset.bucket === "published-images"
    : presenter?.artworkAssetId === values.artworkAssetId &&
      presenter?.artworkStatus === "published";
  const portraitChanged =
    values.artworkAssetId !== (presenter?.artworkAssetId ?? "");

  function changeValue(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function handleUpload() {
    const validationMessage = validateShowArtwork(file);
    if (validationMessage) {
      setUploadError(validationMessage);
      return;
    }
    if (!canUploadPortrait) {
      setUploadError("Your account does not have media upload permission.");
      return;
    }

    setUploading(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const asset = await uploadShowArtwork(file, values.artworkAlt, uploadKey);
      setUploadedAsset(asset);
      changeValue("artworkAssetId", asset.id);
      setUploadMessage("Photo uploaded privately as a draft.");
    } catch (uploadFailure) {
      setUploadError(getErrorMessage(uploadFailure, "Photo upload failed."));
    } finally {
      setUploading(false);
    }
  }

  async function handlePublishPhoto() {
    if (!uploadedAsset || !canPublishPortrait) return;
    setPublishingPhoto(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const asset = await publishShowArtwork(uploadedAsset.id);
      setUploadedAsset(asset);
      setUploadMessage("Photo published and ready to be assigned.");
    } catch (publishError) {
      setUploadError(
        getErrorMessage(publishError, "Could not publish presenter photo."),
      );
    } finally {
      setPublishingPhoto(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (isEditing && !canEdit) {
      setError("Your account does not have permission to edit presenters.");
      return;
    }
    if (!isEditing && !canCreate) {
      setError("Your account does not have permission to create presenters.");
      return;
    }

    const validationError = validatePresenterForm({ file, values });
    if (validationError) {
      setError(validationError);
      return;
    }
    if (
      presenter?.status === "published" &&
      portraitChanged &&
      values.artworkAssetId &&
      !portraitIsPublished
    ) {
      setError(
        "A published presenter cannot reference draft artwork. Unpublish the profile or publish the photo before changing it.",
      );
      return;
    }

    setSaving(true);
    try {
      const slug = values.slug.trim();
      if (await presenterSlugExists(slug, presenter?.id ?? null)) {
        setError("A presenter with this slug already exists.");
        return;
      }

      const presenterValues = {
        name: values.name.trim(),
        slug,
        bio: values.bio.trim() || null,
        artwork_asset_id: values.artworkAssetId || null,
      };
      if (isEditing) {
        presenterValues.featured_rank =
          values.featuredRank === "" ? null : Number(values.featuredRank);
      }

      const savedPresenter = isEditing
        ? await updatePresenter(presenter.id, presenterValues)
        : await createPresenter(presenterValues);
      onSaved(
        isEditing
          ? "Presenter profile saved."
          : `Presenter created as a draft (${savedPresenter.name}).`,
      );
    } catch (saveError) {
      setError(getSaveErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="presenter-editor__backdrop">
      <section
        aria-labelledby="presenter-editor-title"
        aria-modal="true"
        className="presenter-editor"
        role="dialog"
      >
        <div className="presenter-editor__header">
          <div>
            <span className="admin-eyebrow">
              {isEditing ? "PRESENTER / EDIT" : "PRESENTER / NEW"}
            </span>
            <h2 id="presenter-editor-title">
              {isEditing ? "Edit presenter" : "Create presenter"}
            </h2>
          </div>
          <button
            aria-label="Close presenter editor"
            className="presenter-editor__close"
            disabled={saving || uploading || publishingPhoto}
            onClick={onCancel}
            type="button"
          >
            ×
          </button>
        </div>
        {error && (
          <div className="admin-alert" role="alert">
            {error}
          </div>
        )}

        <form className="presenter-editor__form" onSubmit={handleSubmit}>
          <label className="admin-field" htmlFor="presenter-name">
            <span>Name *</span>
            <input
              autoComplete="off"
              id="presenter-name"
              maxLength={160}
              onChange={(event) => changeValue("name", event.target.value)}
              required
              value={values.name}
            />
          </label>
          <label className="admin-field" htmlFor="presenter-slug">
            <span>Slug *</span>
            <input
              autoComplete="off"
              id="presenter-slug"
              maxLength={200}
              onChange={(event) => changeValue("slug", event.target.value)}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              placeholder="presenter-name"
              required
              value={values.slug}
            />
            <small>Use lowercase letters, numbers and single hyphens.</small>
          </label>
          <label className="admin-field" htmlFor="presenter-bio">
            <span>Biography</span>
            <textarea
              id="presenter-bio"
              onChange={(event) => changeValue("bio", event.target.value)}
              rows={6}
              value={values.bio}
            />
          </label>
          {isEditing && (
            <label className="admin-field" htmlFor="presenter-featured-rank">
              <span>Featured rank</span>
              <input
                id="presenter-featured-rank"
                max="32767"
                min="0"
                onChange={(event) =>
                  changeValue("featuredRank", event.target.value)
                }
                type="number"
                value={values.featuredRank}
              />
              <small>Leave blank to remove the featured rank.</small>
            </label>
          )}

          <fieldset className="presenter-editor__portrait">
            <legend>Presenter photo</legend>
            {portraitUrl ? (
              <img
                alt={values.artworkAlt || `${values.name || "Presenter"} portrait`}
                className="presenter-editor__preview"
                src={portraitUrl}
              />
            ) : (
              <p className="admin-muted">No public presenter photo selected.</p>
            )}
            <label className="admin-field" htmlFor="presenter-photo">
              <span>Choose an image (10 MiB maximum)</span>
              <input
                accept="image/jpeg,image/png,image/webp,image/avif"
                disabled={uploading}
                id="presenter-photo"
                onChange={(event) => {
                  const selectedFile = event.target.files?.[0];
                  if (!selectedFile) return;
                  setFile(selectedFile);
                  setUploadKey(crypto.randomUUID());
                  setUploadedAsset(null);
                  setUploadError("");
                  setUploadMessage("");
                }}
                type="file"
              />
            </label>
            <label className="admin-field" htmlFor="presenter-photo-alt">
              <span>New photo alternative text</span>
              <input
                disabled={!file}
                id="presenter-photo-alt"
                maxLength={500}
                onChange={(event) => changeValue("artworkAlt", event.target.value)}
                value={values.artworkAlt}
              />
              {!file && (
                <small>
                  Uses the existing photo description until you select a new image.
                </small>
              )}
            </label>
            {file && (
              <button
                className="presenter-management__secondary-action"
                disabled={
                  uploading || !canUploadPortrait || Boolean(uploadedAsset)
                }
                onClick={() => void handleUpload()}
                type="button"
              >
                {uploading
                  ? "Uploading…"
                  : uploadedAsset
                    ? "Photo uploaded"
                    : "Upload photo"}
              </button>
            )}
            {uploadedAsset?.status === "draft" && canPublishPortrait && (
              <button
                className="presenter-management__secondary-action"
                disabled={publishingPhoto}
                onClick={() => void handlePublishPhoto()}
                type="button"
              >
                {publishingPhoto ? "Publishing…" : "Publish photo"}
              </button>
            )}
            {uploadedAsset?.status === "draft" && !canPublishPortrait && (
              <small>
                Photo remains private. Media publish permission is required before
                it can be used on a public presenter profile.
              </small>
            )}
            {file && !canUploadPortrait && (
              <small>Your account does not have media upload permission.</small>
            )}
            {uploadError && (
              <p className="admin-alert" role="alert">
                {uploadError}
              </p>
            )}
            {uploadMessage && (
              <p className="presenter-editor__upload-message" role="status">
                {uploadMessage}
              </p>
            )}
            {values.artworkAssetId && (
              <button
                className="admin-text-button"
                disabled={saving || uploading || publishingPhoto}
                onClick={() => {
                  changeValue("artworkAssetId", "");
                  setUploadedAsset(null);
                  setFile(null);
                  setUploadError("");
                  setUploadMessage("");
                }}
                type="button"
              >
                Remove photo from this profile
              </button>
            )}
          </fieldset>

          <div className="presenter-editor__actions">
            <button
              className="presenter-management__secondary-action"
              disabled={saving || uploading || publishingPhoto}
              onClick={onCancel}
              type="button"
            >
              Cancel
            </button>
            <button
              className="admin-button"
              disabled={saving || uploading || publishingPhoto}
              type="submit"
            >
              {saving ? "Saving…" : isEditing ? "Save changes" : "Create draft"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function ShowAssignmentEditor({ onCancel, onSave, presenter }) {
  const [showChoices, setShowChoices] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadChoices() {
      setLoading(true);
      setError("");
      try {
        const choices = await getPresenterShowChoices();
        if (!active) return;
        setShowChoices(choices);
        setSelectedIds(
          choices
            .filter((show) => show.presenter_id === presenter.id)
            .map((show) => show.id),
        );
      } catch (loadError) {
        if (active) {
          setError(
            getErrorMessage(
              loadError,
              "Could not load shows. Your show edit permission may be required.",
            ),
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadChoices();
    return () => {
      active = false;
    };
  }, [presenter.id, reloadKey]);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    const saved = await onSave({
      presenterId: presenter.id,
      selectedShowIds: selectedIds,
      showChoices,
    });
    setSaving(false);
    if (saved) onCancel();
  }

  return (
    <div className="presenter-editor__backdrop">
      <section
        aria-labelledby="presenter-assignments-title"
        aria-modal="true"
        className="presenter-editor presenter-editor--assignments"
        role="dialog"
      >
        <div className="presenter-editor__header">
          <div>
            <span className="admin-eyebrow">PRESENTER / SHOWS</span>
            <h2 id="presenter-assignments-title">
              Assign shows to {presenter.name}
            </h2>
          </div>
          <button
            aria-label="Close show assignments"
            className="presenter-editor__close"
            disabled={saving}
            onClick={onCancel}
            type="button"
          >
            ×
          </button>
        </div>
        <p className="presenter-assignment__note">
          Assignments update <code>shows.presenter_id</code> and require show
          edit permission. Removing an assignment does not alter the show itself.
        </p>
        {error && (
          <div className="admin-alert" role="alert">
            <span>{error}</span>
            <button
              className="admin-text-button"
              onClick={() => setReloadKey((key) => key + 1)}
              type="button"
            >
              Retry
            </button>
          </div>
        )}
        {loading ? (
          <div className="admin-inline-state" aria-live="polite">
            Loading shows…
          </div>
        ) : showChoices.length === 0 && !error ? (
          <div className="admin-inline-state" role="status">
            No shows are currently visible to this account.
          </div>
        ) : (
          <form className="presenter-assignment__list" onSubmit={handleSubmit}>
            {showChoices.map((show) => (
              <label className="presenter-assignment__row" key={show.id}>
                <input
                  checked={selectedIds.includes(show.id)}
                  onChange={(event) =>
                    setSelectedIds((current) =>
                      event.target.checked
                        ? [...current, show.id]
                        : current.filter((id) => id !== show.id),
                    )
                  }
                  type="checkbox"
                />
                <span>
                  <strong>{show.title}</strong>
                  <small>
                    /{show.slug} · {show.status}
                    {show.presenter_id && show.presenter_id !== presenter.id
                      ? " · assigned to another presenter"
                      : ""}
                  </small>
                </span>
              </label>
            ))}
            <div className="presenter-editor__actions">
              <button
                className="presenter-management__secondary-action"
                disabled={saving}
                onClick={onCancel}
                type="button"
              >
                Cancel
              </button>
              <button
                className="admin-button"
                disabled={saving}
                type="submit"
              >
                {saving ? "Saving…" : "Save assignments"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

function validatePresenterForm({ file, values }) {
  const name = values.name.trim();
  const slug = values.slug.trim();
  if (!name || name.length > 160) {
    return "Presenter name must be between 1 and 160 characters.";
  }
  if (!slugPattern.test(slug)) {
    return "Slug must use lowercase letters and numbers separated by single hyphens.";
  }
  if (file && !values.artworkAssetId) {
    return validateShowArtwork(file) || "Upload the selected portrait before saving.";
  }
  if (values.featuredRank !== "") {
    const rank = Number(values.featuredRank);
    if (!Number.isInteger(rank) || rank < 0 || rank > 32767) {
      return "Featured rank must be a whole number from 0 to 32767.";
    }
  }
  return "";
}

function presenterStatusMessage(status) {
  if (status === "published") return "Presenter profile published.";
  if (status === "archived") return "Presenter profile archived.";
  return "Presenter profile returned to draft.";
}

function getSaveErrorMessage(error) {
  if (error?.code === "23505") {
    return "A presenter with this slug or featured rank already exists.";
  }
  if (error?.code === "23514") return error.message;
  if (error?.code === "42501") {
    return "The database denied this action. Check presenter and media permissions.";
  }
  return getErrorMessage(error, "Could not save the presenter.");
}

function getErrorMessage(error, fallback) {
  return error instanceof Error && error.message ? error.message : fallback;
}
