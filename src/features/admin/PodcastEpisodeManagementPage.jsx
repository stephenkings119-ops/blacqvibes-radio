import { useEffect, useState } from "react";
import { useAdminAuth } from "./adminAuthContext";
import {
  createPodcastEpisode,
  deletePodcastEpisode,
  episodeSlugExists,
  listEpisodePodcasts,
  listPodcastEpisodes,
  transitionPodcastEpisodeStatus,
  updatePodcastEpisode,
} from "./podcastEpisodeManagementRepository";
import {
  getEpisodeVideoUrl,
  publishEpisodeAudio,
  publishEpisodeVideo,
  uploadEpisodeAudio,
  uploadEpisodeVideo,
  validateEpisodeAudio,
  validateEpisodeVideo,
} from "./podcastEpisodeMediaApi";
import {
  getShowArtworkUrl,
  publishShowArtwork,
  uploadShowArtwork,
  validateShowArtwork,
} from "./showMediaApi";
import "./podcast-episode-management.css";

const pageSize = 15;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default function PodcastEpisodeManagementPage() {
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
  const canUploadAudio = hasPermission("create", "media");
  const canPublishAudio = hasPermission("publish", "media");
  const canUploadArtwork = canUploadAudio;
  const canPublishArtwork = canPublishAudio;
  const canUploadVideo = canUploadAudio;
  const canPublishVideo = canPublishAudio;
  const canDelete = hasPermission("manage");

  const [episodes, setEpisodes] = useState([]);
  const [podcasts, setPodcasts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [podcastsLoading, setPodcastsLoading] = useState(true);
  const [error, setError] = useState("");
  const [podcastError, setPodcastError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [podcastFilter, setPodcastFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [editor, setEditor] = useState(null);
  const [busyEpisodeId, setBusyEpisodeId] = useState("");
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(page, pageCount);

  useEffect(() => {
    let active = true;
    async function loadEpisodes() {
      setLoading(true);
      setError("");
      try {
        const result = await listPodcastEpisodes({
          page: currentPage,
          pageSize,
          search,
          status: statusFilter,
          podcastId: podcastFilter,
        });
        if (active) {
          setEpisodes(result.items);
          setTotalCount(result.totalCount);
        }
      } catch (loadError) {
        if (active) setError(errorMessage(loadError, "Could not load episodes."));
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadEpisodes();
    return () => {
      active = false;
    };
  }, [currentPage, podcastFilter, reloadKey, search, statusFilter]);

  useEffect(() => {
    let active = true;
    async function loadPodcasts() {
      setPodcastsLoading(true);
      setPodcastError("");
      try {
        const result = await listEpisodePodcasts();
        if (active) setPodcasts(result);
      } catch (loadError) {
        if (active) {
          setPodcastError(errorMessage(loadError, "Could not load podcasts."));
        }
      } finally {
        if (active) setPodcastsLoading(false);
      }
    }
    void loadPodcasts();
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

  function changeFilter(setter, value) {
    setPage(1);
    setter(value);
  }

  function handleSaved(message) {
    setEditor(null);
    setNotice(message);
    setActionError("");
    setPage(1);
    refresh();
  }

  async function handleStatusChange(episode, nextStatus) {
    const requiredPermission =
      nextStatus === "archived" || episode.status === "archived"
        ? "archive"
        : "publish";
    if (!hasPermission(requiredPermission)) return;
    if (
      nextStatus === "archived" &&
      !window.confirm(`Archive “${episode.title}”? It will no longer be public.`)
    ) {
      return;
    }
    if (
      nextStatus === "published" &&
      ((episode.audioAssetId && episode.audio?.status !== "published") ||
        (episode.artworkAssetId && episode.artwork?.status !== "published") ||
        (episode.videoAssetId && episode.video?.status !== "published"))
    ) {
      setActionError("Publish all attached media before publishing this episode.");
      return;
    }

    setBusyEpisodeId(episode.id);
    setActionError("");
    setNotice("");
    try {
      await transitionPodcastEpisodeStatus(episode.id, nextStatus);
      setNotice(statusMessage(nextStatus));
      refresh();
    } catch (statusError) {
      setActionError(errorMessage(statusError, "Could not update episode status."));
    } finally {
      setBusyEpisodeId("");
    }
  }

  async function handleDeleteEpisode(episode) {
    if (!canDelete) return;
    if (
      !window.confirm(
        `Permanently delete “${episode.title}”? This removes the episode and its associated artwork/audio/video. This cannot be undone.`,
      )
    ) {
      return;
    }
    setBusyEpisodeId(episode.id);
    setActionError("");
    setNotice("");
    try {
      await deletePodcastEpisode(episode.id);
      setNotice(`“${episode.title}” was permanently deleted.`);
      refresh();
    } catch (deleteError) {
      setActionError(
        errorMessage(deleteError, "Could not delete episode."),
      );
    } finally {
      setBusyEpisodeId("");
    }
  }

  async function handleAudioPublish(episode) {
    if (!canPublishAudio || !episode.audioAssetId || episode.audio?.status === "published") {
      return;
    }
    setBusyEpisodeId(episode.id);
    setActionError("");
    setNotice("");
    try {
      await publishEpisodeAudio(episode.audioAssetId);
      setNotice("Audio published to the public audio bucket.");
      refresh();
    } catch (publishError) {
      setActionError(errorMessage(publishError, "Could not publish episode audio."));
    } finally {
      setBusyEpisodeId("");
    }
  }

  async function handleArtworkPublish(episode) {
    if (!canPublishArtwork || !episode.artworkAssetId || episode.artwork?.status === "published") {
      return;
    }
    setBusyEpisodeId(episode.id);
    setActionError("");
    setNotice("");
    try {
      await publishShowArtwork(episode.artworkAssetId);
      setNotice("Artwork published to the public image bucket.");
      refresh();
    } catch (publishError) {
      setActionError(errorMessage(publishError, "Could not publish episode artwork."));
    } finally {
      setBusyEpisodeId("");
    }
  }

  async function handleVideoPublish(episode) {
    if (!canPublishVideo || !episode.videoAssetId || episode.video?.status === "published") {
      return;
    }
    setBusyEpisodeId(episode.id);
    setActionError("");
    setNotice("");
    try {
      await publishEpisodeVideo(episode.videoAssetId);
      setNotice("Video published to the public video bucket.");
      refresh();
    } catch (publishError) {
      setActionError(errorMessage(publishError, "Could not publish episode video."));
    } finally {
      setBusyEpisodeId("");
    }
  }

  return (
    <section className="admin-page podcast-episode-management">
      <div className="admin-page__heading">
        <div>
          <span className="admin-eyebrow">CONTENT / MANAGEMENT</span>
          <h1>Podcast Episodes</h1>
          <p>Manage episode details, audio and publication status.</p>
        </div>
        {canCreate && (
          <button
            className="admin-button"
            onClick={() => {
              setNotice("");
              setEditor({ episode: null });
            }}
            type="button"
          >
            Create episode
          </button>
        )}
      </div>

      {notice && <div className="admin-alert episode-success" role="status">{notice}</div>}
      {actionError && <div className="admin-alert" role="alert">{actionError}</div>}

      <div className="episode-toolbar">
        <form className="episode-search" onSubmit={submitSearch}>
          <label className="admin-field" htmlFor="episode-search">
            <span>Search episode titles</span>
            <input
              id="episode-search"
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Enter an episode title"
              value={searchInput}
            />
          </label>
          <button className="admin-button" type="submit">Search</button>
        </form>
        <label className="admin-field episode-filter">
          <span>Podcast</span>
          <select
            onChange={(event) => changeFilter(setPodcastFilter, event.target.value)}
            value={podcastFilter}
          >
            <option value="all">All podcasts</option>
            {podcasts.map((podcast) => (
              <option key={podcast.id} value={podcast.id}>{podcast.title}</option>
            ))}
          </select>
        </label>
        <label className="admin-field episode-filter">
          <span>Episode status</span>
          <select
            onChange={(event) => changeFilter(setStatusFilter, event.target.value)}
            value={statusFilter}
          >
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <button className="episode-refresh" disabled={loading} onClick={refresh} type="button">
          Refresh
        </button>
      </div>

      {podcastError && (
        <div className="admin-alert" role="alert">
          <span>{podcastError}</span>
          <button className="admin-text-button" onClick={refresh} type="button">Retry</button>
        </div>
      )}
      {error ? (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button className="admin-text-button" onClick={refresh} type="button">Retry</button>
        </div>
      ) : loading ? (
        <div className="admin-card episode-state" aria-live="polite">Loading episodes…</div>
      ) : episodes.length === 0 ? (
        <div className="admin-card episode-state" role="status">
          <span className="admin-eyebrow">EPISODE LIBRARY</span>
          <h2>{totalCount === 0 ? "No episodes found." : "No episodes on this page."}</h2>
          <p>
            {search || statusFilter !== "all" || podcastFilter !== "all"
              ? "Try changing the search or filters."
              : canCreate
                ? "Create an episode to begin. New records are saved as drafts."
                : "Episodes will appear here when available to your account."}
          </p>
        </div>
      ) : (
        <>
          <div className="episode-count" aria-live="polite">
            {totalCount} {totalCount === 1 ? "episode" : "episodes"}
          </div>
          <div className="episode-grid">
            {episodes.map((episode) => (
              <EpisodeCard
                busy={busyEpisodeId === episode.id}
                canArchive={canArchive}
                canEdit={canEdit}
                canDelete={canDelete}
                canPublish={canPublish}
                canPublishAudio={canPublishAudio}
                canPublishArtwork={canPublishArtwork}
                canPublishVideo={canPublishVideo}
                key={episode.id}
                onAudioPublish={() => void handleAudioPublish(episode)}
                onArtworkPublish={() => void handleArtworkPublish(episode)}
                onDelete={() => void handleDeleteEpisode(episode)}
                onEdit={() => {
                  setNotice("");
                  setEditor({ episode });
                }}
                onStatusChange={(status) => void handleStatusChange(episode, status)}
                onVideoPublish={() => void handleVideoPublish(episode)}
                episode={episode}
              />
            ))}
          </div>
          {pageCount > 1 && (
            <nav aria-label="Episode pages" className="episode-pagination">
              <button className="episode-refresh" disabled={currentPage <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))} type="button">Previous</button>
              <span>Page {currentPage} of {pageCount}</span>
              <button className="episode-refresh" disabled={currentPage >= pageCount || loading} onClick={() => setPage((current) => Math.min(pageCount, current + 1))} type="button">Next</button>
            </nav>
          )}
        </>
      )}

      {editor && (
        <EpisodeEditor
          canCreate={canCreate}
          canEdit={canEdit}
          canPublishAudio={canPublishAudio}
          canPublishArtwork={canPublishArtwork}
          canPublishVideo={canPublishVideo}
          canUploadAudio={canUploadAudio}
          canUploadArtwork={canUploadArtwork}
          canUploadVideo={canUploadVideo}
          episode={editor.episode}
          key={editor.episode?.id ?? "new-episode"}
          onCancel={() => setEditor(null)}
          onSaved={handleSaved}
          onMediaUpdated={refresh}
          podcasts={podcasts}
          podcastsLoading={podcastsLoading}
        />
      )}
    </section>
  );
}

function EpisodeCard({ episode, busy, canArchive, canDelete, canEdit, canPublish, canPublishAudio, canPublishArtwork, canPublishVideo, onDelete, onEdit, onStatusChange, onAudioPublish, onArtworkPublish, onVideoPublish }) {
  const podcastCanPublish = isPodcastPublishable(episode.podcast);
  const audioIsPublished = !episode.audioAssetId || episode.audio?.status === "published";
  const artworkIsPublished = !episode.artworkAssetId || episode.artwork?.status === "published";
  return (
    <article className="admin-card episode-card">
      <div className="episode-card__artwork">
        {episode.artwork?.publicUrl ? (
          <img alt={episode.artwork.altText || `${episode.title} artwork`} src={episode.artwork.publicUrl} />
        ) : (
          <span>No public artwork</span>
        )}
      </div>
      <div className="episode-card__topline">
        <span className={`episode-status episode-status--${episode.status}`}>{episode.status}</span>
        <span className="episode-card__number">
          {episode.episodeNumber === null ? "Episode number not set" : `Episode ${episode.episodeNumber}`}
        </span>
      </div>
      <h2>{episode.title}</h2>
      <p className="episode-card__podcast">
        {episode.podcast?.title || "Podcast unavailable"}
        {episode.podcast?.presenterName ? ` · ${episode.podcast.presenterName}` : ""}
      </p>
      <p className="episode-card__description">{episode.description || "No description provided."}</p>
      <dl className="episode-card__metadata">
        <div><dt>Slug</dt><dd>/{episode.slug}</dd></div>
        <div><dt>Audio</dt><dd>{episode.audioAssetId ? `${episode.audio?.status || "unavailable"}${episode.audio?.mimeType ? ` · ${episode.audio.mimeType}` : ""}` : "Not attached"}</dd></div>
        <div><dt>Artwork</dt><dd>{episode.artworkAssetId ? episode.artwork?.status || "unavailable" : "Not attached"}</dd></div>
        <div><dt>Video</dt><dd>{episode.videoAssetId ? episode.video?.status || "unavailable" : "Not attached"}</dd></div>
        <div><dt>Duration</dt><dd>{formatDuration(episode.durationSeconds)}</dd></div>
        <div><dt>Updated</dt><dd>{formatDate(episode.updatedAt)}</dd></div>
      </dl>
      <div className="episode-card__actions">
        {canEdit && <button className="admin-button" onClick={onEdit} type="button">Edit</button>}
        {episode.audioAssetId && episode.audio?.status !== "published" && canPublishAudio && (
          <button className="episode-secondary" disabled={busy} onClick={onAudioPublish} type="button">Publish audio</button>
        )}
        {episode.artworkAssetId && episode.artwork?.status !== "published" && canPublishArtwork && (
          <button className="episode-secondary" disabled={busy} onClick={onArtworkPublish} type="button">Publish artwork</button>
        )}
        {episode.videoAssetId && episode.video?.status !== "published" && canPublishVideo && (
          <button className="episode-secondary" disabled={busy} onClick={onVideoPublish} type="button">Publish video</button>
        )}
        {episode.status === "draft" && canPublish && (
          <button className="episode-secondary" disabled={busy || !podcastCanPublish || !audioIsPublished || !artworkIsPublished} onClick={() => onStatusChange("published")} title={!podcastCanPublish ? "The podcast must be published first." : !audioIsPublished || !artworkIsPublished ? "Publish all attached media first." : undefined} type="button">Publish episode</button>
        )}
        {episode.status === "published" && canPublish && (
          <button className="episode-secondary" disabled={busy} onClick={() => onStatusChange("draft")} type="button">Unpublish</button>
        )}
        {episode.status === "archived" && canArchive && (
          <button className="episode-secondary" disabled={busy} onClick={() => onStatusChange("draft")} type="button">Restore to draft</button>
        )}
        {episode.status !== "archived" && canArchive && (
          <button className="episode-secondary" disabled={busy} onClick={() => onStatusChange("archived")} type="button">Archive</button>
        )}
        {canDelete && (
          <button className="episode-secondary episode-secondary--delete" disabled={busy} onClick={() => onDelete(episode)} type="button">Delete permanently</button>
        )}
      </div>
    </article>
  );
}

function EpisodeEditor({ episode, podcasts, podcastsLoading, canCreate, canEdit, canUploadAudio, canPublishAudio, canUploadArtwork, canPublishArtwork, canUploadVideo, canPublishVideo, onCancel, onSaved, onMediaUpdated }) {
  const isEditing = Boolean(episode);
  const [values, setValues] = useState(() => ({
    podcastId: episode?.podcastId ?? "",
    title: episode?.title ?? "",
    slug: episode?.slug ?? "",
    description: episode?.description ?? "",
    category: episode?.category ?? "",
    episodeNumber: episode?.episodeNumber ?? "",
    durationSeconds: episode?.durationSeconds ?? "",
    artworkAssetId: episode?.artworkAssetId ?? "",
    audioAssetId: episode?.audioAssetId ?? "",
    videoAssetId: episode?.videoAssetId ?? "",
    artworkAlt: episode?.artwork?.altText ?? "",
  }));
  const [file, setFile] = useState(null);
  const [uploadKey, setUploadKey] = useState("");
  const [uploadedAsset, setUploadedAsset] = useState(null);
  const [artworkFile, setArtworkFile] = useState(null);
  const [artworkUploadKey, setArtworkUploadKey] = useState("");
  const [uploadedArtworkAsset, setUploadedArtworkAsset] = useState(null);
  const [videoFile, setVideoFile] = useState(null);
  const [videoUploadKey, setVideoUploadKey] = useState("");
  const [uploadedVideoAsset, setUploadedVideoAsset] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [audioPublishing, setAudioPublishing] = useState(false);
  const [artworkUploading, setArtworkUploading] = useState(false);
  const [artworkPublishing, setArtworkPublishing] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoPublishing, setVideoPublishing] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const eligiblePodcasts = podcasts.filter(isPodcastPublishable);
  const podcastOptions = episode?.podcast &&
    !eligiblePodcasts.some((podcast) => podcast.id === episode.podcastId)
    ? [...eligiblePodcasts, episode.podcast]
    : eligiblePodcasts;
  const audioStatus = uploadedAsset?.status ?? episode?.audio?.status;
  const newPrivateAudioOnPublishedEpisode =
    episode?.status === "published" &&
    values.audioAssetId !== episode.audioAssetId &&
    audioStatus !== "published";
  const artworkStatus = uploadedArtworkAsset?.status ?? episode?.artwork?.status;
  const newPrivateArtworkOnPublishedEpisode =
    episode?.status === "published" &&
    values.artworkAssetId !== episode.artworkAssetId &&
    artworkStatus !== "published";
  const videoStatus = uploadedVideoAsset?.status ?? episode?.video?.status;
  const newPrivateVideoOnPublishedEpisode =
    episode?.status === "published" &&
    values.videoAssetId !== episode.videoAssetId &&
    videoStatus !== "published";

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

  async function handleUpload() {
    const validation = validateEpisodeAudio(file);
    if (validation) {
      setUploadError(validation);
      return;
    }
    if (!canUploadAudio) {
      setUploadError("Your account does not have permission to upload media.");
      return;
    }
    setUploading(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const key = uploadKey || crypto.randomUUID();
      setUploadKey(key);
      const asset = await uploadEpisodeAudio(file, key);
      setUploadedAsset(asset);
      changeValue("audioAssetId", asset.id);
      setUploadMessage(`Audio uploaded as ${asset.status} media. Save the episode to attach it.`);
      onMediaUpdated();
    } catch (uploadFailure) {
      setUploadError(errorMessage(uploadFailure, "Could not upload episode audio."));
    } finally {
      setUploading(false);
    }
  }

  async function handleAudioPublish() {
    if (!uploadedAsset?.id || !canPublishAudio) return;
    setAudioPublishing(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const published = await publishEpisodeAudio(uploadedAsset.id);
      setUploadedAsset(published);
      setUploadMessage("Audio published. Save the episode to attach it.");
      onMediaUpdated();
    } catch (publishFailure) {
      setUploadError(errorMessage(publishFailure, "Could not publish episode audio."));
    } finally {
      setAudioPublishing(false);
    }
  }

  async function handleArtworkUpload() {
    const validation = validateShowArtwork(artworkFile);
    if (validation) {
      setUploadError(validation);
      return;
    }
    if (!canUploadArtwork) {
      setUploadError("Your account does not have permission to upload media.");
      return;
    }
    setArtworkUploading(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const key = artworkUploadKey || crypto.randomUUID();
      setArtworkUploadKey(key);
      const asset = await uploadShowArtwork(artworkFile, values.artworkAlt, key);
      setUploadedArtworkAsset(asset);
      changeValue("artworkAssetId", asset.id);
      setUploadMessage(`Artwork uploaded as ${asset.status} media. Save the episode to attach it.`);
      onMediaUpdated();
    } catch (uploadFailure) {
      setUploadError(errorMessage(uploadFailure, "Could not upload episode artwork."));
    } finally {
      setArtworkUploading(false);
    }
  }

  async function handleArtworkPublish() {
    if (!uploadedArtworkAsset?.id || !canPublishArtwork) return;
    setArtworkPublishing(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const published = await publishShowArtwork(uploadedArtworkAsset.id);
      setUploadedArtworkAsset(published);
      setUploadMessage("Artwork published. Save the episode to attach it.");
      onMediaUpdated();
    } catch (publishFailure) {
      setUploadError(errorMessage(publishFailure, "Could not publish episode artwork."));
    } finally {
      setArtworkPublishing(false);
    }
  }

  async function handleVideoUpload() {
    const validation = validateEpisodeVideo(videoFile);
    if (validation) {
      setUploadError(validation);
      return;
    }
    if (!canUploadVideo) {
      setUploadError("Your account does not have permission to upload media.");
      return;
    }
    setUploadingVideo(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const key = videoUploadKey || crypto.randomUUID();
      setVideoUploadKey(key);
      const asset = await uploadEpisodeVideo(videoFile, key);
      setUploadedVideoAsset(asset);
      changeValue("videoAssetId", asset.id);
      setUploadMessage(`Video uploaded as ${asset.status} media. Save the episode to attach it.`);
      onMediaUpdated();
    } catch (uploadFailure) {
      setUploadError(errorMessage(uploadFailure, "Could not upload episode video."));
    } finally {
      setUploadingVideo(false);
    }
  }

  async function handleVideoPublish() {
    if (!uploadedVideoAsset?.id || !canPublishVideo) return;
    setVideoPublishing(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const published = await publishEpisodeVideo(uploadedVideoAsset.id);
      setUploadedVideoAsset(published);
      setUploadMessage("Video published. Save the episode to attach it.");
      onMediaUpdated();
    } catch (publishFailure) {
      setUploadError(errorMessage(publishFailure, "Could not publish episode video."));
    } finally {
      setVideoPublishing(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (!(isEditing ? canEdit : canCreate)) {
      setError("Your account does not have permission to save episode details.");
      return;
    }
    if (!values.podcastId) {
      setError("Choose a podcast for this episode.");
      return;
    }
    const title = values.title.trim();
    const slug = values.slug.trim();
    if (!title || title.length > 200) {
      setError("Enter an episode title between 1 and 200 characters.");
      return;
    }
    if (!slugPattern.test(slug)) {
      setError("Use a lowercase URL slug with letters, numbers and single hyphens.");
      return;
    }
    if (newPrivateAudioOnPublishedEpisode || newPrivateArtworkOnPublishedEpisode || newPrivateVideoOnPublishedEpisode) {
      setError("Publish replacement media or return this episode to draft before saving it.");
      return;
    }

    const episodeNumber = optionalInteger(values.episodeNumber, "Episode number", setError);
    if (episodeNumber === undefined) return;
    const durationSeconds = optionalInteger(values.durationSeconds, "Duration", setError);
    if (durationSeconds === undefined) return;
    const payload = {
      podcast_id: values.podcastId,
      title,
      slug,
      description: values.description.trim() || null,
      category: values.category.trim() || null,
      episode_number: episodeNumber,
      duration_seconds: durationSeconds,
      artwork_asset_id: values.artworkAssetId || null,
      audio_asset_id: values.audioAssetId || null,
      video_asset_id: values.videoAssetId || null,
    };
    setSaving(true);
    try {
      if (await episodeSlugExists(slug, episode?.id ?? null)) {
        setError("That episode slug is already in use.");
        return;
      }
      const saved = isEditing
        ? await updatePodcastEpisode(episode.id, payload)
        : await createPodcastEpisode(payload);
      onSaved(isEditing ? `“${saved.title}” saved.` : `“${saved.title}” created as a draft.`);
    } catch (saveFailure) {
      setError(errorMessage(saveFailure, "Could not save the episode."));
    } finally {
      setSaving(false);
    }
  }

  const canSave = isEditing ? canEdit : canCreate;
  const uploadStatus = uploadedAsset?.status ?? episode?.audio?.status;
  const uploadBucket = uploadedAsset?.bucket ?? episode?.audio?.bucketId;
  const artworkPreviewUrl = getShowArtworkUrl(uploadedArtworkAsset) || episode?.artwork?.publicUrl;
  const videoPreviewUrl = getEpisodeVideoUrl(uploadedVideoAsset) || episode?.video?.publicUrl;

  return (
    <div className="episode-editor__backdrop">
      <section aria-labelledby="episode-editor-title" aria-modal="true" className="episode-editor" role="dialog">
        <header className="episode-editor__header">
          <div><span className="admin-eyebrow">PODCASTS / EPISODES</span><h2 id="episode-editor-title">{isEditing ? "Edit episode" : "Create episode"}</h2></div>
          <button aria-label="Close episode editor" className="episode-editor__close" disabled={saving || uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onClick={onCancel} type="button">×</button>
        </header>
        {error && <div className="admin-alert" role="alert">{error}</div>}
        <form className="episode-editor__form" onSubmit={(event) => void handleSubmit(event)}>
          <label className="admin-field">
            <span>Podcast</span>
            <select disabled={podcastsLoading || !canSave} onChange={(event) => changeValue("podcastId", event.target.value)} required value={values.podcastId}>
              <option value="">Choose a podcast</option>
              {podcastOptions.map((podcast) => <option key={podcast.id} value={podcast.id}>{podcast.title} · {podcast.status}</option>)}
            </select>
            <small>
              {eligiblePodcasts.length === 0
                ? "Publish a podcast before creating episodes."
                : "Only published, active podcasts are available for new episodes."}
              {episode?.podcast && !isPodcastPublishable(episode.podcast)
                ? ` This episode's current podcast is ${episode.podcast.status} and is not publicly available.`
                : ""}
            </small>
          </label>
          <div className="episode-editor__fields">
            <label className="admin-field"><span>Episode title</span><input maxLength="200" onChange={(event) => changeTitle(event.target.value)} required value={values.title} /></label>
            <label className="admin-field"><span>URL slug</span><input onChange={(event) => changeValue("slug", slugify(event.target.value))} pattern="[a-z0-9]+(-[a-z0-9]+)*" required value={values.slug} /><small>Lowercase letters and numbers separated by single hyphens.</small></label>
            <label className="admin-field"><span>Category</span><input onChange={(event) => changeValue("category", event.target.value)} value={values.category} /></label>
            <label className="admin-field"><span>Episode number</span><input min="0" onChange={(event) => changeValue("episodeNumber", event.target.value)} type="number" value={values.episodeNumber} /></label>
            <label className="admin-field"><span>Duration (seconds)</span><input min="0" onChange={(event) => changeValue("durationSeconds", event.target.value)} type="number" value={values.durationSeconds} /></label>
          </div>
          <label className="admin-field"><span>Description</span><textarea onChange={(event) => changeValue("description", event.target.value)} rows="5" value={values.description} /></label>
          <fieldset className="episode-editor__audio">
            <legend>Episode artwork</legend>
            {artworkPreviewUrl && <img alt={values.artworkAlt || `${values.title || "Episode"} artwork`} className="episode-editor__artwork-preview" src={artworkPreviewUrl} />}
            <p>
              {values.artworkAssetId ? `Attached asset: ${values.artworkAssetId}` : "No artwork asset attached."}
              {artworkStatus ? ` Status: ${artworkStatus}.` : ""}
            </p>
            <label className="admin-field"><span>Artwork alt text</span><input onChange={(event) => changeValue("artworkAlt", event.target.value)} value={values.artworkAlt} /></label>
            {canUploadArtwork && <label className="admin-field"><span>Upload artwork (JPEG, PNG, WebP or AVIF; up to 10 MiB)</span><input accept="image/jpeg,image/png,image/webp,image/avif" disabled={uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onChange={(event) => { setArtworkFile(event.target.files?.[0] ?? null); setArtworkUploadKey(""); setUploadError(""); setUploadMessage(""); }} type="file" /></label>}
            {canUploadArtwork && <button className="episode-secondary" disabled={!artworkFile || uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onClick={() => void handleArtworkUpload()} type="button">{artworkUploading ? "Uploading artwork…" : "Upload artwork"}</button>}
            {uploadedArtworkAsset?.status === "draft" && canPublishArtwork && <button className="episode-secondary" disabled={uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onClick={() => void handleArtworkPublish()} type="button">{artworkPublishing ? "Publishing artwork…" : "Publish artwork asset"}</button>}
            {!canUploadArtwork && <p>Your account does not have media upload permission.</p>}
          </fieldset>
          <fieldset className="episode-editor__audio">
            <legend>Episode audio</legend>
            <p>
              {values.audioAssetId ? `Attached asset: ${values.audioAssetId}` : "No audio asset attached."}
              {uploadStatus ? ` Status: ${uploadStatus}.` : ""}
              {uploadBucket ? ` Storage: ${uploadBucket}.` : ""}
            </p>
            {canUploadAudio && <label className="admin-field"><span>Upload audio file (MP3, M4A, AAC, OGG or WAV; up to 200 MiB)</span><input accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav" disabled={uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setUploadKey(""); setUploadError(""); setUploadMessage(""); }} type="file" /></label>}
            {canUploadAudio && <button className="episode-secondary" disabled={!file || uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onClick={() => void handleUpload()} type="button">{uploading ? "Uploading…" : "Upload audio"}</button>}
            {uploadedAsset?.status === "draft" && canPublishAudio && <button className="episode-secondary" disabled={uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onClick={() => void handleAudioPublish()} type="button">{audioPublishing ? "Publishing audio…" : "Publish audio asset"}</button>}
            {uploadError && <p className="episode-editor__error" role="alert">{uploadError}</p>}
            {uploadMessage && <p className="episode-editor__message" role="status">{uploadMessage}</p>}
            {!canUploadAudio && <p>Your account does not have media upload permission.</p>}
          </fieldset>
          <fieldset className="episode-editor__video">
            <legend>Episode video</legend>
            {videoPreviewUrl && <video className="episode-editor__video-preview" controls poster={episode?.artwork?.publicUrl || undefined} src={videoPreviewUrl} />}
            <p>
              {values.videoAssetId ? `Attached asset: ${values.videoAssetId}` : "No video asset attached."}
              {videoStatus ? ` Status: ${videoStatus}.` : ""}
            </p>
            {canUploadVideo && <label className="admin-field"><span>Upload video file (MP4, WebM, OGG or QuickTime; up to 500 MiB)</span><input accept="video/mp4,video/webm,video/ogg,video/quicktime" disabled={uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onChange={(event) => { setVideoFile(event.target.files?.[0] ?? null); setVideoUploadKey(""); setUploadError(""); setUploadMessage(""); }} type="file" /></label>}
            {canUploadVideo && <button className="episode-secondary" disabled={!videoFile || uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onClick={() => void handleVideoUpload()} type="button">{uploadingVideo ? "Uploading…" : "Upload video"}</button>}
            {uploadedVideoAsset?.status === "draft" && canPublishVideo && <button className="episode-secondary" disabled={uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onClick={() => void handleVideoPublish()} type="button">{videoPublishing ? "Publishing video…" : "Publish video asset"}</button>}
            {uploadError && <p className="episode-editor__error" role="alert">{uploadError}</p>}
            {uploadMessage && <p className="episode-editor__message" role="status">{uploadMessage}</p>}
            {!canUploadVideo && <p>Your account does not have media upload permission.</p>}
          </fieldset>
          <div className="episode-editor__actions">
            <button className="episode-secondary" disabled={saving || uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing} onClick={onCancel} type="button">Cancel</button>
            <button className="admin-button" disabled={!canSave || saving || uploading || audioPublishing || artworkUploading || artworkPublishing || uploadingVideo || videoPublishing || newPrivateAudioOnPublishedEpisode || newPrivateArtworkOnPublishedEpisode || newPrivateVideoOnPublishedEpisode} type="submit">{saving ? "Saving…" : "Save episode"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function optionalInteger(value, label, setError) {
  if (value === "" || value === null || value === undefined) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    setError(`${label} must be a non-negative whole number.`);
    return undefined;
  }
  return parsed;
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

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return "Not set";
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "—" : date.toLocaleDateString();
}

function statusMessage(status) {
  if (status === "published") return "Episode published.";
  if (status === "archived") return "Episode archived and removed from public listings.";
  return "Episode returned to draft.";
}

function isPodcastPublishable(podcast) {
  return Boolean(
    podcast?.status === "published" &&
      !podcast.archivedAt &&
      podcast.publishedAt &&
      new Date(podcast.publishedAt).valueOf() <= Date.now(),
  );
}

function errorMessage(error, fallback) {
  return error instanceof Error && error.message ? error.message : fallback;
}
