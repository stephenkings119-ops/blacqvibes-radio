import { useEffect, useState } from "react";
import { useAdminAuth } from "./adminAuthContext";
import {
  createNewsArticle,
  deleteNewsArticle,
  listNewsArticles,
  listNewsCategories,
  newsArticleSlugExists,
  transitionNewsArticleStatus,
  updateNewsArticle,
} from "./newsManagementRepository";
import {
  getShowArtworkUrl,
  publishShowArtwork,
  uploadShowArtwork,
  validateShowArtwork,
} from "./showMediaApi";
import "./mix-news-management.css";

const pageSize = 12;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default function NewsManagementPage() {
  const { permissions, profile } = useAdminAuth();
  const can = (action, section = "news") =>
    profile?.role === "master_admin" ||
    permissions.some((item) => item.section === section && [action, "manage"].includes(item.action));
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [categoryId, setCategoryId] = useState("all");
  const [page, setPage] = useState(1);
  const [count, setCount] = useState(0);
  const [editor, setEditor] = useState(null);
  const [busyId, setBusyId] = useState("");
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  const currentPage = Math.min(page, pageCount);

  useEffect(() => {
    let active = true;
    Promise.all([
      listNewsArticles({ page: currentPage, pageSize, search, status, categoryId }),
      listNewsCategories(),
    ]).then(([result, availableCategories]) => {
      if (!active) return;
      setItems(result.items);
      setCount(result.totalCount);
      setCategories(availableCategories);
    }).catch((loadError) => {
      if (active) setError(errorMessage(loadError, "Could not load news articles."));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [categoryId, currentPage, reload, search, status]);

  function refresh() { setLoading(true); setError(""); setReload((value) => value + 1); }
  function submitSearch(event) {
    event.preventDefault(); setLoading(true); setError(""); setPage(1); setSearch(searchInput.trim());
  }
  function saved(message) {
    setEditor(null); setNotice(message); setActionError(""); setPage(1); refresh();
  }

  async function changeStatus(article, nextStatus) {
    const action = nextStatus === "archived" || article.status === "archived" ? "archive" : "publish";
    if (!can(action)) return;
    if (nextStatus === "archived" && !window.confirm(`Archive “${article.title}”?`)) return;
    if (nextStatus === "published") {
      if (article.categoryId && !article.category?.active) {
        setActionError("Choose an active news category before publishing this article."); return;
      }
      if (article.imageAssetId && article.imageStatus !== "published") {
        setActionError("Publish the featured image before publishing this article."); return;
      }
    }
    setBusyId(article.id); setActionError(""); setNotice("");
    try {
      await transitionNewsArticleStatus(article.id, nextStatus);
      setNotice(statusMessage(nextStatus)); refresh();
    } catch (changeError) {
      setActionError(errorMessage(changeError, "Could not update article status."));
    } finally { setBusyId(""); }
  }

  async function deleteArticle(article) {
    if (!can("manage")) return;
    if (
      !window.confirm(
        `Permanently delete “${article.title}”? This removes the article and its featured image. This cannot be undone.`,
      )
    ) {
      return;
    }
    setBusyId(article.id); setActionError(""); setNotice("");
    try {
      await deleteNewsArticle(article.id);
      setNotice(`“${article.title}” was permanently deleted.`); refresh();
    } catch (deleteError) {
      setActionError(errorMessage(deleteError, "Could not delete article."));
    } finally { setBusyId(""); }
  }

  async function publishImage(article) {
    if (!article.imageAssetId || !can("publish", "media")) return;
    setBusyId(article.id); setActionError(""); setNotice("");
    try {
      await publishShowArtwork(article.imageAssetId);
      setNotice("Featured image published."); refresh();
    } catch (publishError) {
      setActionError(errorMessage(publishError, "Could not publish featured image."));
    } finally { setBusyId(""); }
  }

  return (
    <section className="admin-page content-management news-management">
      <header className="admin-page__heading">
        <div><span className="admin-eyebrow">CONTENT / MANAGEMENT</span><h1>News &amp; Articles</h1><p>Write, categorize and publish station news.</p></div>
        {can("create") && <button className="admin-button" onClick={() => setEditor({ article: null })} type="button">Create article</button>}
      </header>
      {notice && <div className="admin-alert content-success" role="status">{notice}</div>}
      {actionError && <div className="admin-alert" role="alert">{actionError}</div>}

      <div className="content-toolbar">
        <form className="content-search" onSubmit={submitSearch}>
          <label className="admin-field" htmlFor="news-search"><span>Search article titles</span><input id="news-search" onChange={(event) => setSearchInput(event.target.value)} value={searchInput} /></label>
          <button className="admin-button" type="submit">Search</button>
        </form>
        <label className="admin-field"><span>Status</span><select onChange={(event) => { setLoading(true); setError(""); setPage(1); setStatus(event.target.value); }} value={status}><option value="all">All statuses</option><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label>
        <label className="admin-field"><span>Category</span><select onChange={(event) => { setLoading(true); setError(""); setPage(1); setCategoryId(event.target.value); }} value={categoryId}><option value="all">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}{category.is_active ? "" : " (inactive)"}</option>)}</select></label>
        <button className="content-secondary" disabled={loading} onClick={refresh} type="button">Refresh</button>
      </div>
      <p className="content-note">Publishing takes effect immediately. The existing schema has no scheduled-publication field.</p>

      {error ? <div className="admin-alert" role="alert">{error} <button className="admin-text-button" onClick={refresh} type="button">Retry</button></div> : loading ? <div className="admin-card content-state" aria-live="polite">Loading articles…</div> : items.length === 0 ? <div className="admin-card content-state" role="status"><span className="admin-eyebrow">NEWS DESK</span><h2>{count ? "No articles on this page." : "No articles found."}</h2><p>{search || categoryId !== "all" || status !== "all" ? "Try another search or filter." : "Create an article to begin. New articles are saved as drafts."}</p></div> : <>
        <p className="content-count">{count} {count === 1 ? "article" : "articles"}</p>
        <div className="content-grid">{items.map((article) => <article className="admin-card content-card" key={article.id}>
          <div className="content-card__image">{article.imageUrl ? <img alt="" src={article.imageUrl} /> : <span>NO FEATURED IMAGE</span>}</div>
          <div className="content-card__body">
            <div className="content-card__top"><span className={`content-status content-status--${article.status}`}>{article.status}</span><code>{article.slug}</code></div>
            <h2>{article.title}</h2><p className="content-muted">{article.category?.name ?? "Uncategorized"}{article.authorName ? ` · ${article.authorName}` : ""}</p>
            {article.excerpt && <p className="content-description">{article.excerpt}</p>}
            <dl className="content-meta"><div><dt>Featured image</dt><dd>{article.imageStatus ?? "Not attached"}</dd></div><div><dt>Published</dt><dd>{article.publishedAt ? new Date(article.publishedAt).toLocaleDateString() : "—"}</dd></div></dl>
            <div className="content-actions">
              {can("edit") && <button className="content-secondary" onClick={() => setEditor({ article })} type="button">Edit</button>}
              {can("publish", "media") && article.imageAssetId && article.imageStatus === "draft" && <button className="content-secondary" disabled={busyId === article.id} onClick={() => publishImage(article)} type="button">Publish image</button>}
              {article.status === "draft" && can("publish") && <button className="admin-button" disabled={busyId === article.id} onClick={() => changeStatus(article, "published")} type="button">Publish</button>}
              {article.status === "published" && can("publish") && <button className="content-secondary" disabled={busyId === article.id} onClick={() => changeStatus(article, "draft")} type="button">Unpublish</button>}
              {article.status !== "archived" && can("archive") && <button className="content-secondary" disabled={busyId === article.id} onClick={() => changeStatus(article, "archived")} type="button">Archive</button>}
              {article.status === "archived" && can("archive") && <button className="content-secondary" disabled={busyId === article.id} onClick={() => changeStatus(article, "draft")} type="button">Restore</button>}
              {can("manage") && <button className="content-secondary content-secondary--delete" disabled={busyId === article.id} onClick={() => deleteArticle(article)} type="button">Delete permanently</button>}
            </div>
          </div>
        </article>)}</div>
        <Pagination page={currentPage} pageCount={pageCount} onChange={(value) => { setLoading(true); setPage(value); }} />
      </>}
      {editor && <NewsEditor article={editor.article} categories={categories} canCreate={can("create")} canEdit={can("edit")} canUpload={can("create", "media")} canPublishMedia={can("publish", "media")} onCancel={() => setEditor(null)} onSaved={saved} />}
    </section>
  );
}

function NewsEditor({ article, categories, canCreate, canEdit, canUpload, canPublishMedia, onCancel, onSaved }) {
  const [values, setValues] = useState(() => ({
    title: article?.title ?? "", slug: article?.slug ?? "", excerpt: article?.excerpt ?? "",
    body: article?.body?.join("\n\n") ?? "", categoryId: article?.categoryId ?? "",
    authorName: article?.authorName ?? "", imageId: article?.imageAssetId ?? "",
  }));
  const [slugEdited, setSlugEdited] = useState(Boolean(article));
  const [image, setImage] = useState(article ? { status: article.imageStatus, bucket: article.imageUrl ? "published-images" : "draft-images" } : null);
  const [error, setError] = useState(""); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const editable = article ? canEdit : canCreate;
  function change(field, value) {
    setValues((current) => {
      const next = { ...current, [field]: value };
      if (field === "title" && !slugEdited) next.slug = slugify(value);
      return next;
    });
  }

  async function upload(file) {
    const validation = validateShowArtwork(file);
    if (validation) { setError(validation); return; }
    if (!canUpload) { setError("You do not have permission to upload media."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const asset = await uploadShowArtwork(file, `${values.title || "News"} featured image`, `news-${crypto.randomUUID()}`);
      change("imageId", asset.id); setImage(asset); setMessage("Featured image uploaded as private draft media.");
    } catch (uploadError) { setError(errorMessage(uploadError, "Image upload failed.")); }
    finally { setBusy(false); }
  }

  async function publishImage() {
    if (!canPublishMedia) { setError("You do not have permission to publish media."); return; }
    setBusy(true); setError(""); setMessage("");
    try { const asset = await publishShowArtwork(values.imageId); setImage(asset); setMessage("Featured image published."); }
    catch (publishError) { setError(errorMessage(publishError, "Could not publish the featured image.")); }
    finally { setBusy(false); }
  }

  async function submit(event) {
    event.preventDefault(); setError(""); setMessage("");
    const title = values.title.trim(); const slug = values.slug.trim();
    if (!title || title.length > 240) return setError("Title is required and must be 240 characters or fewer.");
    if (!slugPattern.test(slug)) return setError("Use a lowercase URL slug with letters, numbers and single hyphens.");
    if (article?.status === "published" && values.imageId && image?.status !== "published") return setError("Publish the replacement image or unpublish this article before saving.");
    setBusy(true);
    try {
      if (await newsArticleSlugExists(slug, article?.id ?? null)) return setError("That article slug is already in use.");
      const body = values.body.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
      const payload = {
        title, slug, excerpt: values.excerpt.trim() || null, body,
        category_id: values.categoryId || null, author_name: values.authorName.trim() || null,
        image_asset_id: values.imageId || null,
      };
      const result = article ? await updateNewsArticle(article.id, payload) : await createNewsArticle(payload);
      onSaved(article ? `“${result.title}” saved.` : `“${result.title}” created as a draft.`);
    } catch (saveError) { setError(errorMessage(saveError, "Could not save article.")); }
    finally { setBusy(false); }
  }

  const selectedCategory = categories.find((category) => category.id === values.categoryId);
  const preview = image?.status === "published" && image.bucket === "published-images"
    ? getShowArtworkUrl({ id: values.imageId, path: image.path, bucket: image.bucket, kind: "image", status: image.status })
    : article?.imageUrl;
  return <div className="content-editor__backdrop"><section aria-labelledby="news-editor-title" aria-modal="true" className="content-editor" role="dialog">
    <header className="content-editor__header"><div><span className="admin-eyebrow">ARTICLE DETAILS</span><h2 id="news-editor-title">{article ? "Edit article" : "Create article"}</h2></div><button aria-label="Close" className="content-close" onClick={onCancel} type="button">×</button></header>
    <form className="content-form" onSubmit={submit}>
      <div className="content-fields">
        <label className="admin-field"><span>Title</span><input disabled={!editable || busy} maxLength={240} onChange={(e) => change("title", e.target.value)} required value={values.title} /></label>
        <label className="admin-field"><span>Slug</span><input disabled={!editable || busy} onChange={(e) => { setSlugEdited(true); change("slug", e.target.value); }} required value={values.slug} /></label>
        <label className="admin-field"><span>Category</span><select disabled={!editable || busy} onChange={(e) => change("categoryId", e.target.value)} value={values.categoryId}><option value="">No category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}{category.is_active ? "" : " (inactive)"}</option>)}</select>{selectedCategory && !selectedCategory.is_active && <small>Inactive categories cannot be used on published articles.</small>}</label>
        <label className="admin-field"><span>Author name</span><input disabled={!editable || busy} onChange={(e) => change("authorName", e.target.value)} value={values.authorName} /><small>The schema stores author_name as text; it has no author profile relationship.</small></label>
        <label className="admin-field content-fields__wide"><span>Excerpt</span><textarea disabled={!editable || busy} onChange={(e) => change("excerpt", e.target.value)} rows="2" value={values.excerpt} /></label>
        <label className="admin-field content-fields__wide"><span>Article body</span><textarea disabled={!editable || busy} onChange={(e) => change("body", e.target.value)} placeholder="Separate paragraphs with a blank line" rows="10" value={values.body} /></label>
      </div>
      <fieldset className="content-media"><legend>Featured image</legend>{values.imageId ? <p>Asset {values.imageId} · {image?.status || "attached"} {image?.bucket ? `· ${image.bucket}` : ""}</p> : <p>No featured image attached.</p>}{preview && <img className="content-preview" alt="Featured image preview" src={preview} />}<label className="admin-field"><span>Upload featured image</span><input accept="image/jpeg,image/png,image/webp,image/avif" disabled={!canUpload || busy} onChange={(e) => { const file = e.target.files?.[0]; if (file) upload(file); e.target.value = ""; }} type="file" /></label>{canPublishMedia && image?.status === "draft" && <button className="content-secondary" disabled={busy} onClick={publishImage} type="button">Publish image</button>}{!canUpload && <small>You do not have the media.create permission.</small>}</fieldset>
      {error && <p className="content-form__error" role="alert">{error}</p>}{message && <p className="content-form__message" role="status">{message}</p>}
      <p className="content-form__note">Publishing is immediate. The current schema has no scheduled_at field; published_at is assigned by the database when published.</p>
      <footer className="content-form__actions"><button className="content-secondary" disabled={busy} onClick={onCancel} type="button">Cancel</button><button className="admin-button" disabled={!editable || busy} type="submit">{busy ? "Saving…" : "Save draft"}</button></footer>
    </form>
  </section></div>;
}

function Pagination({ page, pageCount, onChange }) { return <nav aria-label="Article pages" className="content-pagination"><button className="content-secondary" disabled={page <= 1} onClick={() => onChange(page - 1)} type="button">Previous</button><span>Page {page} of {pageCount}</span><button className="content-secondary" disabled={page >= pageCount} onClick={() => onChange(page + 1)} type="button">Next</button></nav>; }
function slugify(value) { return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
function errorMessage(error, fallback) { return typeof error?.message === "string" && error.message.trim() ? error.message : fallback; }
function statusMessage(status) { return status === "archived" ? "Article archived." : status === "draft" ? "Article returned to drafts." : "Article published."; }
