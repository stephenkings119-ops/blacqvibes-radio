import { useEffect, useMemo, useState } from "react";
import { useAdminAuth } from "./adminAuthContext";
import {
  createShow,
  deleteShow,
  getAvailablePresenters,
  listShows,
  saveShowSchedules,
  showSlugExists,
  transitionShowStatus,
  updateShow,
} from "./showManagementRepository";
import {
  getShowArtworkUrl,
  getShowVideoUrl,
  publishShowArtwork,
  publishShowVideo,
  uploadShowArtwork,
  uploadShowVideo,
  validateShowArtwork,
  validateShowVideo,
} from "./showMediaApi";
import "./show-management.css";

const pageSize = 15;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const weekdays = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
];

export default function ShowManagementPage() {
  const { permissions, profile } = useAdminAuth();
  const isMaster = profile?.role === "master_admin";
  const hasPermission = (action, section = "shows") =>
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
  const canUploadVideo = hasPermission("create", "media");
  const canPublishVideo = hasPermission("publish", "media");
  const canDelete = hasPermission("manage");

  const [shows, setShows] = useState([]);
  const [presenters, setPresenters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [presentersLoading, setPresentersLoading] = useState(true);
  const [error, setError] = useState("");
  const [presenterError, setPresenterError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyShowId, setBusyShowId] = useState("");

  useEffect(() => {
    let active = true;
    async function loadShows() {
      setLoading(true);
      setError("");
      try {
        const result = await listShows({
          page,
          pageSize,
          search,
          status: statusFilter,
        });
        if (active) {
          setShows(result.items);
          setTotalCount(result.totalCount);
        }
      } catch (loadError) {
        if (active) setError(getErrorMessage(loadError, "Could not load shows."));
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadShows();
    return () => {
      active = false;
    };
  }, [page, reloadKey, search, statusFilter]);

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
            getErrorMessage(loadError, "Could not load available presenters."),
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

  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  useEffect(() => {
    if (!loading && page > pageCount) setPage(pageCount);
  }, [loading, page, pageCount]);

  const editorKey = editor?.show?.id ?? "new-show";
  const presenterOptions = useMemo(() => {
    if (!editor?.show?.presenterId) return presenters;
    if (presenters.some((presenter) => presenter.id === editor.show.presenterId)) {
      return presenters;
    }
    return [
      ...presenters,
      {
        id: editor.show.presenterId,
        name: editor.show.presenterName || "Currently assigned presenter",
        status: "unavailable",
      },
    ];
  }, [editor, presenters]);

  function refresh() {
    setReloadKey((key) => key + 1);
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

  async function handleStatusChange(show, nextStatus) {
    const requiredPermission =
      nextStatus === "archived" || show.status === "archived"
        ? "archive"
        : "publish";
    if (!hasPermission(requiredPermission)) return;
    if (
      nextStatus === "archived" &&
      !window.confirm(`Archive "${show.title}"? It will no longer be public.`)
    ) {
      return;
    }

    setBusyShowId(show.id);
    setActionError("");
    setNotice("");
    try {
      await transitionShowStatus(show.id, nextStatus);
      setNotice(statusSuccessMessage(nextStatus));
      refresh();
    } catch (statusError) {
      setActionError(getErrorMessage(statusError, "Could not update show status."));
    } finally {
      setBusyShowId("");
    }
  }

  async function handleDeleteShow(show) {
    if (!canDelete) return;
    if (
      !window.confirm(
        `Permanently delete "${show.title}"? This removes the show and its associated artwork/video. This cannot be undone.`,
      )
    ) {
      return;
    }
    setBusyShowId(show.id);
    setActionError("");
    setNotice("");
    try {
      await deleteShow(show.id);
      setNotice(`“${show.title}” was permanently deleted.`);
      refresh();
    } catch (deleteError) {
      setActionError(
        getErrorMessage(deleteError, "Could not delete show."),
      );
    } finally {
      setBusyShowId("");
    }
  }

  async function handleArtworkPublish(show) {
    if (!canPublishArtwork || !show.artworkAssetId) return;
    setBusyShowId(show.id);
    setActionError("");
    setNotice("");
    try {
      await publishShowArtwork(show.artworkAssetId);
      setNotice("Artwork published. It is now available to the show.");
      refresh();
    } catch (publishError) {
      setActionError(
        getErrorMessage(publishError, "Could not publish show artwork."),
      );
    } finally {
      setBusyShowId("");
    }
  }

  async function handleVideoPublish(show) {
    if (!canPublishVideo || !show.videoAssetId) return;
    setBusyShowId(show.id);
    setActionError("");
    setNotice("");
    try {
      await publishShowVideo(show.videoAssetId);
      setNotice("Video published. It is now available to the show.");
      refresh();
    } catch (publishError) {
      setActionError(
        getErrorMessage(publishError, "Could not publish show video."),
      );
    } finally {
      setBusyShowId("");
    }
  }

  return (
    <section className="admin-page show-management">
      <div className="admin-page__heading">
        <div>
          <span className="admin-eyebrow">CONTENT / MANAGEMENT</span>
          <h1>Shows</h1>
          <p>Manage show records, presenters, artwork and broadcast slots.</p>
        </div>
        {canCreate && (
          <button
            className="admin-button"
            onClick={() => {
              setNotice("");
              setEditor({ show: null });
            }}
            type="button"
          >
            Create show
          </button>
        )}
      </div>

      {notice && (
        <div className="admin-alert show-management__success" role="status">
          {notice}
        </div>
      )}
      {actionError && (
        <div className="admin-alert" role="alert">
          {actionError}
        </div>
      )}

      <div className="show-management__toolbar">
        <form className="show-management__search" onSubmit={submitSearch}>
          <label className="admin-field" htmlFor="show-search">
            <span>Search show titles</span>
            <input
              id="show-search"
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Enter a show title"
              value={searchInput}
            />
          </label>
          <button className="admin-button" type="submit">
            Search
          </button>
        </form>
        <label className="admin-field show-management__status-filter">
          <span>Show status</span>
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
        <button
          className="show-management__refresh"
          disabled={loading}
          onClick={refresh}
          type="button"
        >
          Refresh
        </button>
      </div>

      {presenterError && (
        <div className="admin-alert" role="alert">
          <span>{presenterError}</span>
          <button
            className="admin-text-button"
            onClick={refresh}
            type="button"
          >
            Retry
          </button>
        </div>
      )}

      {error ? (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button className="admin-text-button" onClick={refresh} type="button">
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="admin-card show-management__state" aria-live="polite">
          Loading shows…
        </div>
      ) : shows.length === 0 ? (
        <div className="admin-card show-management__state" role="status">
          <span className="admin-eyebrow">SHOW DIRECTORY</span>
          <h2>{totalCount === 0 ? "No shows found." : "No shows on this page."}</h2>
          <p>
            {search || statusFilter !== "all"
              ? "Try changing the search or status filter."
              : canCreate
                ? "Create a show record to begin. New records are saved as drafts."
                : "Shows will appear here when available to your account."}
          </p>
        </div>
      ) : (
        <>
          <div className="show-management__count" aria-live="polite">
            {totalCount} {totalCount === 1 ? "show" : "shows"}
          </div>
          <div className="show-management__grid">
            {shows.map((show) => (
              <ShowCard
                busy={busyShowId === show.id}
                canArchive={canArchive}
                canDelete={canDelete}
                canEdit={canEdit}
                canPublish={canPublish}
                canPublishArtwork={canPublishArtwork}
                canPublishVideo={canPublishVideo}
                key={show.id}
                onArtworkPublish={() => void handleArtworkPublish(show)}
                onDelete={() => void handleDeleteShow(show)}
                onEdit={() => {
                  setNotice("");
                  setEditor({ show });
                }}
                onStatusChange={(nextStatus) =>
                  void handleStatusChange(show, nextStatus)
                }
                onVideoPublish={() => void handleVideoPublish(show)}
                show={show}
              />
            ))}
          </div>
          {pageCount > 1 && (
            <nav aria-label="Show directory pages" className="show-management__pagination">
              <button
                className="show-management__refresh"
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
                className="show-management__refresh"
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
          <ShowEditor
            canCreate={canCreate}
            canEdit={canEdit}
            canPublish={canPublish}
            canUploadArtwork={canUploadArtwork}
            canUploadVideo={canUploadVideo}
            canPublishArtwork={canPublishArtwork}
            canPublishVideo={canPublishVideo}
            key={editorKey}
            onCancel={() => setEditor(null)}
            onSaved={handleSaved}
            presenters={presenterOptions}
            presenterError={presenterError}
            presentersLoading={presentersLoading}
            show={editor.show}
          />
      )}
    </section>
  );
}

function ShowCard({
  busy,
  canArchive,
  canDelete,
  canEdit,
  canPublish,
  canPublishArtwork,
  canPublishVideo,
  onArtworkPublish,
  onDelete,
  onEdit,
  onStatusChange,
  onVideoPublish,
  show,
}) {
  return (
    <article className="admin-card show-card">
      <div className="show-card__image">
        {show.artworkUrl ? (
          <img alt={show.artworkAlt || `${show.title} artwork`} src={show.artworkUrl} />
        ) : (
          <span>No public artwork</span>
        )}
      </div>
      <div className="show-card__body">
        <div className="show-card__title-row">
          <div>
            <span className={`show-status show-status--${show.status}`}>
              {show.status}
            </span>
            <h2>{show.title}</h2>
          </div>
          <span className="show-card__slug">/{show.slug}</span>
        </div>
        <p className="show-card__description">
          {show.description || "No description provided."}
        </p>
        <dl className="show-card__metadata">
          <div>
            <dt>Presenter</dt>
            <dd>{show.presenterName || "Not assigned"}</dd>
          </div>
          <div>
            <dt>Schedule</dt>
            <dd>
              {show.schedules.filter((schedule) => schedule.isActive).length
                ? show.schedules
                    .filter((schedule) => schedule.isActive)
                    .map(formatSchedule)
                    .join(" · ")
                : "No active broadcast slots"}
            </dd>
          </div>
        </dl>
        <div className="show-card__actions">
          {canEdit && (
            <button className="admin-button" onClick={onEdit} type="button">
              Edit
            </button>
          )}
          {show.status === "draft" && canPublish && (
            <button
              className="show-management__secondary-action"
              disabled={busy}
              onClick={() => onStatusChange("published")}
              type="button"
            >
              Publish
            </button>
          )}
          {show.status === "draft" &&
            show.artworkStatus === "draft" &&
            canPublishArtwork && (
              <button
                className="show-management__secondary-action"
                disabled={busy}
                onClick={onArtworkPublish}
                type="button"
              >
                Publish artwork
              </button>
            )}
          {show.status === "draft" &&
            show.videoStatus === "draft" &&
            canPublishVideo && (
              <button
                className="show-management__secondary-action"
                disabled={busy}
                onClick={onVideoPublish}
                type="button"
              >
                Publish video
              </button>
            )}
          {show.status === "published" && canPublish && (
            <button
              className="show-management__secondary-action"
              disabled={busy}
              onClick={() => onStatusChange("draft")}
              type="button"
            >
              Unpublish
            </button>
          )}
          {show.status === "archived" && canArchive && (
            <button
              className="show-management__secondary-action"
              disabled={busy}
              onClick={() => onStatusChange("draft")}
              type="button"
            >
              Restore to draft
            </button>
          )}
          {show.status !== "archived" && canArchive && (
            <button
              className="show-management__secondary-action"
              disabled={busy}
              onClick={() => onStatusChange("archived")}
              type="button"
            >
              Archive
            </button>
          )}
          {canDelete && (
            <button
              className="show-management__secondary-action show-management__delete"
              disabled={busy}
              onClick={() => onDelete(show)}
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

function ShowEditor({
  canCreate,
  canEdit,
  canPublish,
  canUploadArtwork,
  canUploadVideo,
  canPublishArtwork,
  canPublishVideo,
  onCancel,
  onSaved,
  presenters,
  presenterError,
  presentersLoading,
  show,
}) {
  const isEditing = Boolean(show);
  const [values, setValues] = useState(() => ({
    title: show?.title ?? "",
    slug: show?.slug ?? "",
    description: show?.description ?? "",
    broadcastType: show?.broadcastType ?? "",
    azuracastPlaylist: show?.azuracastPlaylist ?? "",
    presenterId: show?.presenterId ?? "",
    artworkAssetId: show?.artworkAssetId ?? "",
    artworkAlt: show?.artworkAlt ?? "",
    videoAssetId: show?.videoAssetId ?? "",
    featuredRank:
      show?.featuredRank === null || show?.featuredRank === undefined
        ? ""
        : String(show.featuredRank),
    initialStatus: "draft",
  }));
  const [schedules, setSchedules] = useState(() =>
    (show?.schedules ?? []).map((schedule) => ({
      ...schedule,
      key: schedule.id,
      days: [...schedule.days],
    })),
  );
  const [file, setFile] = useState(null);
  const [uploadKey, setUploadKey] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [uploadedAsset, setUploadedAsset] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [videoFile, setVideoFile] = useState(null);
  const [videoUploadKey, setVideoUploadKey] = useState("");
  const [videoPreviewUrl, setVideoPreviewUrl] = useState("");
  const [uploadedVideoAsset, setUploadedVideoAsset] = useState(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoUploadError, setVideoUploadError] = useState("");
  const [videoUploadMessage, setVideoUploadMessage] = useState("");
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

  useEffect(() => {
    if (!videoFile) {
      setVideoPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(videoFile);
    setVideoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  const artworkUrl =
    previewUrl ||
    getShowArtworkUrl(uploadedAsset) ||
    (!values.artworkAssetId || uploadedAsset
      ? null
      : show?.artworkUrl || null);
  const videoUrl =
    videoPreviewUrl ||
    getShowVideoUrl(uploadedVideoAsset) ||
    (!values.videoAssetId || uploadedVideoAsset
      ? null
      : show?.videoUrl || null);
  const selectedArtworkIsPublished = uploadedAsset
    ? uploadedAsset.status === "published" &&
      uploadedAsset.bucket === "published-images"
    : show?.artworkAssetId === values.artworkAssetId &&
      show?.artworkStatus === "published";
  const selectedVideoIsPublished = uploadedVideoAsset
    ? uploadedVideoAsset.status === "published" &&
      uploadedVideoAsset.bucket === "published-videos"
    : show?.videoAssetId === values.videoAssetId &&
      show?.videoStatus === "published";
  const showNeedsPublishedArtwork =
    show?.status === "published" &&
    values.artworkAssetId &&
    !selectedArtworkIsPublished;
  const showNeedsPublishedVideo =
    show?.status === "published" &&
    values.videoAssetId &&
    !selectedVideoIsPublished;
  const cannotPublishNewShowArtwork =
    !show &&
    values.initialStatus === "published" &&
    values.artworkAssetId &&
    !selectedArtworkIsPublished &&
    !canPublishArtwork;
  const cannotPublishNewShowVideo =
    !show &&
    values.initialStatus === "published" &&
    values.videoAssetId &&
    !selectedVideoIsPublished &&
    !canPublishVideo;

  function changeValue(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function updateSchedule(index, changes) {
    setSchedules((current) =>
      current.map((schedule, scheduleIndex) =>
        scheduleIndex === index ? { ...schedule, ...changes } : schedule,
      ),
    );
  }

  function addSchedule() {
    const nextOrder =
      schedules.reduce(
        (highest, schedule) => Math.max(highest, schedule.slotOrder),
        -1,
      ) + 1;
    setSchedules((current) => [
      ...current,
      {
        key: `new-${nextOrder}-${Date.now()}`,
        id: null,
        slotOrder: nextOrder,
        days: [],
        startTime: "",
        endTime: "",
        timezone: "Africa/Nairobi",
        isActive: true,
      },
    ]);
  }

  function removeNewSchedule(index) {
    setSchedules((current) =>
      current.filter(
        (schedule, scheduleIndex) =>
          scheduleIndex !== index || schedule.id !== null,
      ),
    );
  }

  function toggleDay(index, day) {
    const schedule = schedules[index];
    const days = schedule.days.includes(day)
      ? schedule.days.filter((value) => value !== day)
      : [...schedule.days, day].sort((left, right) => left - right);
    updateSchedule(index, { days });
  }

  async function handleUpload() {
    const validationMessage = validateShowArtwork(file);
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
      const asset = await uploadShowArtwork(file, values.artworkAlt, uploadKey);
      setUploadedAsset(asset);
      changeValue("artworkAssetId", asset.id);
      setUploadMessage("Artwork uploaded privately as a draft.");
    } catch (uploadFailure) {
      setUploadError(getErrorMessage(uploadFailure, "Artwork upload failed."));
    } finally {
      setUploading(false);
    }
  }

  async function handleVideoUpload() {
    const validationMessage = validateShowVideo(videoFile);
    if (validationMessage) {
      setVideoUploadError(validationMessage);
      return;
    }
    if (!canUploadVideo) {
      setVideoUploadError("Your account does not have permission to upload media.");
      return;
    }

    setUploadingVideo(true);
    setVideoUploadError("");
    setVideoUploadMessage("");
    try {
      const asset = await uploadShowVideo(videoFile, videoUploadKey);
      setUploadedVideoAsset(asset);
      changeValue("videoAssetId", asset.id);
      setVideoUploadMessage("Video uploaded privately as a draft.");
    } catch (uploadFailure) {
      setVideoUploadError(getErrorMessage(uploadFailure, "Video upload failed."));
    } finally {
      setUploadingVideo(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (isEditing && !canEdit) {
      setError("Your account does not have permission to edit shows.");
      return;
    }
    if (!isEditing && !canCreate) {
      setError("Your account does not have permission to create shows.");
      return;
    }

    const validationError = validateShowForm({
      file,
      videoFile,
      schedules,
      uploadedAsset,
      uploadedVideoAsset,
      values,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    if (showNeedsPublishedArtwork) {
      setError(
        "A published show cannot be changed to reference draft artwork. Return the show to draft before changing its artwork.",
      );
      return;
    }
    if (showNeedsPublishedVideo) {
      setError(
        "A published show cannot be changed to reference draft video. Return the show to draft before changing its video.",
      );
      return;
    }
    if (cannotPublishNewShowArtwork) {
      setError(
        "Media publish permission is required to publish a show with newly uploaded draft artwork.",
      );
      return;
    }
    if (cannotPublishNewShowVideo) {
      setError(
        "Media publish permission is required to publish a show with newly uploaded draft video.",
      );
      return;
    }

    setSaving(true);
    try {
      const slug = values.slug.trim();
      if (await showSlugExists(slug, show?.id ?? null)) {
        setError("A show with this slug already exists.");
        return;
      }

      const showValues = {
        title: values.title.trim(),
        slug,
        description: values.description.trim() || null,
        broadcast_type: values.broadcastType || null,
        azuracast_playlist: values.azuracastPlaylist.trim() || null,
        presenter_id: values.presenterId || null,
        artwork_asset_id: values.artworkAssetId || null,
        video_asset_id: values.videoAssetId || null,
      };
      if (isEditing) {
        showValues.featured_rank =
          values.featuredRank === "" ? null : Number(values.featuredRank);
      }

      const savedShow = isEditing
        ? await updateShow(show.id, showValues)
        : await createShow(showValues);

      try {
        await saveShowSchedules(
          savedShow.id,
          schedules.map(({ key, ...schedule }) => schedule),
        );
      } catch (scheduleError) {
        onSaved(
          `${isEditing ? "Show changes" : "Show"} were saved, but one or more schedule updates failed: ${getErrorMessage(scheduleError, "request failed")}`,
        );
        return;
      }

      if (!isEditing && values.initialStatus === "published") {
        if (!canPublish) {
          onSaved("Show saved as a draft. Publishing permission is required.");
          return;
        }
        if (uploadedAsset?.status === "draft") {
          try {
            await publishShowArtwork(uploadedAsset.id);
          } catch (publishError) {
            onSaved(
              `Show saved as a draft with private artwork, but artwork publishing failed: ${getErrorMessage(publishError, "request failed")}`,
            );
            return;
          }
        }
        if (uploadedVideoAsset?.status === "draft") {
          try {
            await publishShowVideo(uploadedVideoAsset.id);
          } catch (publishError) {
            onSaved(
              `Show saved as a draft with private video, but video publishing failed: ${getErrorMessage(publishError, "request failed")}`,
            );
            return;
          }
        }
        try {
          await transitionShowStatus(savedShow.id, "published");
          onSaved("Show created and published.");
        } catch (publishError) {
          onSaved(
            `Show created as a draft, but publishing failed: ${getErrorMessage(publishError, "request failed")}`,
          );
        }
        return;
      }

      onSaved(isEditing ? "Show changes saved." : "Show created as a draft.");
    } catch (saveError) {
      setError(getSaveErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="show-editor__backdrop">
      <section
        aria-labelledby="show-editor-title"
        aria-modal="true"
        className="show-editor"
        role="dialog"
      >
        <div className="show-editor__header">
          <div>
            <span className="admin-eyebrow">
              {isEditing ? "SHOW / EDIT" : "SHOW / NEW"}
            </span>
            <h2 id="show-editor-title">{isEditing ? "Edit show" : "Create show"}</h2>
          </div>
          <button
            aria-label="Close show editor"
            className="show-editor__close"
            disabled={saving || uploading}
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

        <form className="show-editor__form" onSubmit={handleSubmit}>
          <label className="admin-field" htmlFor="show-title">
            <span>Title *</span>
            <input
              autoComplete="off"
              id="show-title"
              maxLength={200}
              onChange={(event) => changeValue("title", event.target.value)}
              required
              value={values.title}
            />
          </label>

          <label className="admin-field" htmlFor="show-slug">
            <span>Slug *</span>
            <input
              autoComplete="off"
              id="show-slug"
              maxLength={200}
              onChange={(event) => changeValue("slug", event.target.value)}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              placeholder="example-show"
              required
              value={values.slug}
            />
            <small>Use lowercase letters, numbers and single hyphens.</small>
          </label>

          <label className="admin-field" htmlFor="show-description">
            <span>Description</span>
            <textarea
              id="show-description"
              onChange={(event) =>
                changeValue("description", event.target.value)
              }
              rows={4}
              value={values.description}
            />
          </label>

          <label className="admin-field" htmlFor="show-presenter">
            <span>Presenter</span>
            <select
              disabled={presentersLoading}
              id="show-presenter"
              onChange={(event) => changeValue("presenterId", event.target.value)}
              value={values.presenterId}
            >
              <option value="">No presenter assigned</option>
              {presenters.map((presenter) => (
                <option key={presenter.id} value={presenter.id}>
                  {presenter.name}
                  {presenter.status !== "published" ? " (not publishable)" : ""}
                </option>
              ))}
            </select>
            {presenterError && (
              <small role="alert">{presenterError}</small>
            )}
            {presentersLoading && <small>Loading presenters…</small>}
          </label>

          <label className="admin-field" htmlFor="show-broadcast-type">
            <span>Programme type</span>
            <select
              id="show-broadcast-type"
              onChange={(event) =>
                changeValue("broadcastType", event.target.value)
              }
              value={values.broadcastType}
            >
              <option value="">Not specified</option>
              <option value="live">Live presenter show</option>
              <option value="pre-recorded">Pre-recorded programme</option>
            </select>
            <small>Live shows are only marked LIVE when AzuraCast verifies a presenter is broadcasting.</small>
          </label>

          <label className="admin-field" htmlFor="show-azuracast-playlist">
            <span>AzuraCast playlist name</span>
            <input
              id="show-azuracast-playlist"
              maxLength={200}
              onChange={(event) =>
                changeValue("azuracastPlaylist", event.target.value)
              }
              placeholder="Exact AzuraCast playlist name"
              type="text"
              value={values.azuracastPlaylist}
            />
            <small>For pre-recorded programmes: the exact AzuraCast playlist playing the recording, such as a scheduled playlist name. Leave blank for live or AutoDJ-only shows.</small>
          </label>

          {!isEditing && (
            <label className="admin-field" htmlFor="show-initial-status">
              <span>After creation</span>
              <select
                disabled={!canPublish}
                id="show-initial-status"
                onChange={(event) =>
                  changeValue("initialStatus", event.target.value)
                }
                value={values.initialStatus}
              >
                <option value="draft">Save as draft</option>
                {canPublish && <option value="published">Publish after save</option>}
              </select>
              {!canPublish && (
                <small>Shows are created as drafts; publish permission is required to publish.</small>
              )}
            </label>
          )}

          {isEditing && (
            <label className="admin-field" htmlFor="show-featured-rank">
              <span>Featured rank</span>
              <input
                id="show-featured-rank"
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

          <fieldset className="show-editor__media">
            <legend>Artwork</legend>
            {artworkUrl ? (
              <img
                alt={values.artworkAlt || `${values.title || "Show"} artwork`}
                className="show-editor__artwork-preview"
                src={artworkUrl}
              />
            ) : (
              <p className="admin-muted">No artwork selected.</p>
            )}
            <label className="admin-field" htmlFor="show-artwork-file">
              <span>Choose an image (10 MiB maximum)</span>
              <input
                accept="image/jpeg,image/png,image/webp,image/avif"
                disabled={uploading}
                id="show-artwork-file"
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
            <label className="admin-field" htmlFor="show-artwork-alt">
              <span>Artwork alternative text</span>
              <input
                id="show-artwork-alt"
                maxLength={500}
                onChange={(event) => changeValue("artworkAlt", event.target.value)}
                value={values.artworkAlt}
              />
            </label>
            {file && (
              <button
                className="show-management__secondary-action"
                disabled={uploading || !canUploadArtwork || Boolean(uploadedAsset)}
                onClick={() => void handleUpload()}
                type="button"
              >
                {uploading ? "Uploading…" : uploadedAsset ? "Artwork uploaded" : "Upload artwork"}
              </button>
            )}
            {!canUploadArtwork && file && (
              <small>Your account does not have media upload permission.</small>
            )}
            {uploadedAsset?.status === "draft" && (
              <small>
                Artwork remains private until it is saved to a draft show and published by an administrator with media publish permission.
              </small>
            )}
            {uploadError && (
              <p className="admin-alert" role="alert">
                {uploadError}
              </p>
            )}
            {uploadMessage && (
              <p className="show-editor__upload-message" role="status">
                {uploadMessage}
              </p>
            )}
            {values.artworkAssetId && (
              <button
                className="admin-text-button"
            disabled={saving || uploading || uploadingVideo}
                onClick={() => {
                  changeValue("artworkAssetId", "");
                  setUploadedAsset(null);
                  setFile(null);
                  setUploadError("");
                  setUploadMessage("");
                }}
                type="button"
              >
                Remove artwork from this show
              </button>
            )}
            {show?.artworkAssetId && !values.artworkAssetId && (
              <p className="admin-inline-state">
                The existing media asset is retained; only this show assignment will be removed.
              </p>
            )}
          </fieldset>

          <fieldset className="show-editor__media">
            <legend>Video</legend>
            {videoUrl ? (
              <video
                className="show-editor__video-preview"
                controls
                poster={show.artworkUrl || undefined}
                src={videoUrl}
              />
            ) : (
              <p className="admin-muted">No video selected.</p>
            )}
            <label className="admin-field" htmlFor="show-video-file">
              <span>Choose a video (500 MiB maximum)</span>
              <input
                accept="video/mp4,video/webm,video/ogg,video/quicktime"
                disabled={uploadingVideo}
                id="show-video-file"
                onChange={(event) => {
                  const selectedFile = event.target.files?.[0];
                  if (!selectedFile) return;
                  setVideoFile(selectedFile);
                  setVideoUploadKey(crypto.randomUUID());
                  setUploadedVideoAsset(null);
                  setVideoUploadError("");
                  setVideoUploadMessage("");
                }}
                type="file"
              />
            </label>
            {videoFile && (
              <button
                className="show-management__secondary-action"
                disabled={uploadingVideo || !canUploadVideo || Boolean(uploadedVideoAsset)}
                onClick={() => void handleVideoUpload()}
                type="button"
              >
                {uploadingVideo ? "Uploading…" : uploadedVideoAsset ? "Video uploaded" : "Upload video"}
              </button>
            )}
            {!canUploadVideo && videoFile && (
              <small>Your account does not have media upload permission.</small>
            )}
            {uploadedVideoAsset?.status === "draft" && (
              <small>
                Video remains private until it is saved to a draft show and published by an administrator with media publish permission.
              </small>
            )}
            {videoUploadError && (
              <p className="admin-alert" role="alert">
                {videoUploadError}
              </p>
            )}
            {videoUploadMessage && (
              <p className="show-editor__upload-message" role="status">
                {videoUploadMessage}
              </p>
            )}
            {values.videoAssetId && (
              <button
                className="admin-text-button"
                disabled={saving || uploadingVideo}
                onClick={() => {
                  changeValue("videoAssetId", "");
                  setUploadedVideoAsset(null);
                  setVideoFile(null);
                  setVideoUploadError("");
                  setVideoUploadMessage("");
                }}
                type="button"
              >
                Remove video from this show
              </button>
            )}
            {show?.videoAssetId && !values.videoAssetId && (
              <p className="admin-inline-state">
                The existing media asset is retained; only this show assignment will be removed.
              </p>
            )}
          </fieldset>

          <fieldset className="show-editor__schedules">
            <legend>Broadcast schedule</legend>
            <p className="admin-muted">
              Slots are stored separately. Existing slots are deactivated, not deleted.
            </p>
            {schedules.map((schedule, index) => (
              <div className="show-schedule-editor" key={schedule.key}>
                <div className="show-schedule-editor__heading">
                  <strong>Slot {schedule.slotOrder + 1}</strong>
                  {schedule.id ? (
                    <label className="show-schedule-editor__active">
                      <input
                        checked={schedule.isActive}
                        onChange={(event) =>
                          updateSchedule(index, { isActive: event.target.checked })
                        }
                        type="checkbox"
                      />
                      Active
                    </label>
                  ) : (
                    <button
                      className="admin-text-button"
                      onClick={() => removeNewSchedule(index)}
                      type="button"
                    >
                      Remove unsaved slot
                    </button>
                  )}
                </div>
                <div className="show-schedule-editor__days">
                  {weekdays.map((day) => (
                    <label key={day.value}>
                      <input
                        checked={schedule.days.includes(day.value)}
                        onChange={() => toggleDay(index, day.value)}
                        type="checkbox"
                      />
                      {day.label}
                    </label>
                  ))}
                </div>
                <div className="show-schedule-editor__times">
                  <label className="admin-field">
                    <span>Start time</span>
                    <input
                      onChange={(event) =>
                        updateSchedule(index, { startTime: event.target.value })
                      }
                      required
                      type="time"
                      value={schedule.startTime}
                    />
                  </label>
                  <label className="admin-field">
                    <span>End time (optional)</span>
                    <input
                      onChange={(event) =>
                        updateSchedule(index, { endTime: event.target.value })
                      }
                      type="time"
                      value={schedule.endTime}
                    />
                  </label>
                  <label className="admin-field">
                    <span>Timezone</span>
                    <input
                      maxLength={100}
                      onChange={(event) =>
                        updateSchedule(index, { timezone: event.target.value })
                      }
                      required
                      value={schedule.timezone}
                    />
                  </label>
                </div>
              </div>
            ))}
            {(canCreate || !isEditing) && (
              <button
                className="show-management__secondary-action"
                disabled={saving}
                onClick={addSchedule}
                type="button"
              >
                Add broadcast slot
              </button>
            )}
          </fieldset>

          <div className="show-editor__actions">
            <button
              className="show-management__secondary-action"
              disabled={saving || uploading}
              onClick={onCancel}
              type="button"
            >
              Cancel
            </button>
            <button
              className="admin-button"
              disabled={saving || uploading || uploadingVideo}
              type="submit"
            >
              {saving ? "Saving…" : isEditing ? "Save changes" : "Create show"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function validateShowForm({ file, videoFile, uploadedAsset, uploadedVideoAsset, schedules, values }) {
  const title = values.title.trim();
  const slug = values.slug.trim();
  if (!title || title.length > 200) {
    return "Show title must be between 1 and 200 characters.";
  }
  if (!slugPattern.test(slug)) {
    return "Slug must use lowercase letters and numbers separated by single hyphens.";
  }
  if (file && !uploadedAsset) {
    return validateShowArtwork(file) || "Upload the selected artwork before saving.";
  }
  if (videoFile && !uploadedVideoAsset) {
    return validateShowVideo(videoFile) || "Upload the selected video before saving.";
  }
  if (values.featuredRank !== "") {
    const rank = Number(values.featuredRank);
    if (!Number.isInteger(rank) || rank < 0 || rank > 32767) {
      return "Featured rank must be a whole number from 0 to 32767.";
    }
  }
  for (const schedule of schedules) {
    if (schedule.days.length === 0) {
      return `Select at least one day for schedule slot ${schedule.slotOrder + 1}.`;
    }
    if (!schedule.startTime || !schedule.timezone.trim()) {
      return `Complete the start time and timezone for schedule slot ${schedule.slotOrder + 1}.`;
    }
    if (
      schedule.endTime &&
      schedule.startTime === schedule.endTime
    ) {
      return `Schedule slot ${schedule.slotOrder + 1} cannot start and end at the same time.`;
    }
  }

  return "";
}

function formatSchedule(schedule) {
  const dayNames = schedule.days
    .map((day) => weekdays.find((item) => item.value === day)?.label)
    .filter(Boolean)
    .join("/");
  return `${dayNames} ${schedule.startTime}${schedule.endTime ? `–${schedule.endTime}` : ""} ${schedule.timezone}`;
}

function statusSuccessMessage(status) {
  if (status === "published") return "Show published.";
  if (status === "archived") return "Show archived.";
  return "Show returned to draft.";
}

function getSaveErrorMessage(error) {
  if (error?.code === "23505") return "A show with this slug or featured rank already exists.";
  if (error?.code === "23514") return error.message;
  if (error?.code === "42501") {
    return "The database denied this action. Check your show, media and presenter permissions.";
  }
  return getErrorMessage(error, "Could not save the show.");
}

function getErrorMessage(error, fallback) {
  return error instanceof Error && error.message ? error.message : fallback;
}
