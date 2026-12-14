import { useEffect, useState } from "react";
import {
  DEFAULT_HOMEPAGE_SECTIONS,
  mapHomepageSettings,
  normalizeHomepageSections,
  safeHomepageDestination,
} from "../../data/homepageSettingsMapping.js";
import { listMediaAssets } from "./mediaLibraryRepository.js";
import { getHomepageSettingsForAdmin, saveHomepageSettings } from "./homepageManagementRepository.js";

function nullableText(value) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed || null;
}

export default function HomepageSettingsEditor({ canSave }) {
  const [form, setForm] = useState(null);
  const [sections, setSections] = useState([]);
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      getHomepageSettingsForAdmin().catch(() => null),
      listMediaAssets({ kind: "image", status: "published", page: 1, pageSize: 100 }).catch(() => ({ items: [] })),
    ]).then(([row, media]) => {
      if (!active) return;
      const mapped = mapHomepageSettings(row);
      setForm({
        hero_headline: row?.hero_headline || mapped.hero.headline,
        hero_description: row?.hero_description || "",
        hero_image_asset_id: row?.hero_image_asset_id || "",
        hero_primary_label: row?.hero_primary_label || mapped.hero.primary.label,
        hero_primary_destination: row?.hero_primary_destination || mapped.hero.primary.to,
        hero_secondary_label: row?.hero_secondary_label || mapped.hero.secondary.label,
        hero_secondary_destination: row?.hero_secondary_destination || mapped.hero.secondary.to,
      });
      setSections(normalizeHomepageSections(row?.sections));
      setImages(media.items || []);
      setError(row ? "" : "Homepage settings are unavailable (migration not applied yet). Showing defaults; saving will fail until the homepage_settings table exists.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reloadKey]);

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateSection(index, field, value) {
    setSections((current) =>
      current.map((section, i) => (i === index ? { ...section, [field]: value } : section)),
    );
  }

  function moveSection(index, direction) {
    setSections((current) => {
      const target = index + (direction === "up" ? -1 : 1);
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function save(event) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await saveHomepageSettings({
        hero_headline: nullableText(form.hero_headline),
        hero_description: nullableText(form.hero_description),
        hero_image_asset_id: form.hero_image_asset_id || null,
        hero_primary_label: nullableText(form.hero_primary_label),
        hero_primary_destination: form.hero_primary_destination
          ? safeHomepageDestination(form.hero_primary_destination, "/live")
          : null,
        hero_secondary_label: nullableText(form.hero_secondary_label),
        hero_secondary_destination: form.hero_secondary_destination
          ? safeHomepageDestination(form.hero_secondary_destination, "/shows")
          : null,
        sections: sections.map((section) => ({
          key: section.key,
          visible: section.visible !== false,
          eyebrow: section.eyebrow || "",
          title: section.title || "",
          description: section.description || "",
          actionLabel: section.actionLabel || "",
          actionTo: safeHomepageDestination(
            section.actionTo,
            DEFAULT_HOMEPAGE_SECTIONS.find((entry) => entry.key === section.key)?.actionTo || "/",
          ),
          emptyMessage: section.emptyMessage || "",
        })),
      });
      setNotice("Homepage hero and sections saved. Changes are now live on the public homepage.");
      setReloadKey((value) => value + 1);
    } catch (saveError) {
      setError(saveError.message || "Could not save homepage settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="homepage-settings-title" className="admin-card homepage-settings-editor">
      <div className="homepage-slot__header">
        <div>
          <span className="admin-eyebrow">SITE / HERO &amp; SECTIONS</span>
          <h2 id="homepage-settings-title">Hero and homepage sections</h2>
          <p>Edit the public homepage hero, choose its background image, and control which sections appear, in what order, with what headings.</p>
        </div>
      </div>

      {error && <div className="admin-alert" role="alert">{error}</div>}
      {notice && <p className="content-form__message" role="status">{notice}</p>}

      {loading || !form ? (
        <p role="status">Loading homepage settings…</p>
      ) : (
        <form className="content-form homepage-settings-editor__form" onSubmit={save}>
          <div className="homepage-settings-editor__grid">
            <label className="admin-field">
              <span>HERO HEADLINE</span>
              <input maxLength="200" onChange={(e) => updateField("hero_headline", e.target.value)} value={form.hero_headline} />
            </label>
            <label className="admin-field">
              <span>HERO BACKGROUND IMAGE (PUBLISHED)</span>
              <select onChange={(e) => updateField("hero_image_asset_id", e.target.value)} value={form.hero_image_asset_id}>
                <option value="">None — branded gradient</option>
                {images.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.filename}{asset.alt_text ? ` — ${asset.alt_text}` : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="admin-field">
            <span>HERO DESCRIPTION</span>
            <textarea maxLength="600" onChange={(e) => updateField("hero_description", e.target.value)} rows="3" value={form.hero_description} />
          </label>
          <div className="homepage-settings-editor__grid">
            <label className="admin-field">
              <span>PRIMARY BUTTON LABEL</span>
              <input maxLength="80" onChange={(e) => updateField("hero_primary_label", e.target.value)} value={form.hero_primary_label} />
            </label>
            <label className="admin-field">
              <span>PRIMARY BUTTON DESTINATION</span>
              <input onChange={(e) => updateField("hero_primary_destination", e.target.value)} placeholder="/live or https://…" value={form.hero_primary_destination} />
            </label>
            <label className="admin-field">
              <span>SECONDARY BUTTON LABEL</span>
              <input maxLength="80" onChange={(e) => updateField("hero_secondary_label", e.target.value)} value={form.hero_secondary_label} />
            </label>
            <label className="admin-field">
              <span>SECONDARY BUTTON DESTINATION</span>
              <input onChange={(e) => updateField("hero_secondary_destination", e.target.value)} placeholder="/shows or https://…" value={form.hero_secondary_destination} />
            </label>
          </div>

          <h3 className="homepage-settings-editor__subhead">Homepage sections</h3>
          <ol className="homepage-section-editor">
            {sections.map((section, index) => (
              <li className="homepage-section-editor__row" key={section.key}>
                <div className="homepage-section-editor__top">
                  <label className="homepage-section-editor__visible">
                    <input checked={section.visible !== false} onChange={(e) => updateSection(index, "visible", e.target.checked)} type="checkbox" />
                    <span>Visible</span>
                  </label>
                  <strong>{section.key}</strong>
                  <span className="homepage-section-editor__move">
                    <button className="content-secondary" disabled={index === 0} onClick={() => moveSection(index, "up")} type="button">Move up</button>
                    <button className="content-secondary" disabled={index === sections.length - 1} onClick={() => moveSection(index, "down")} type="button">Move down</button>
                  </span>
                </div>
                <div className="homepage-settings-editor__grid">
                  <label className="admin-field"><span>EYEBROW</span><input onChange={(e) => updateSection(index, "eyebrow", e.target.value)} value={section.eyebrow || ""} /></label>
                  <label className="admin-field"><span>TITLE</span><input onChange={(e) => updateSection(index, "title", e.target.value)} value={section.title || ""} /></label>
                  <label className="admin-field"><span>ACTION LABEL</span><input onChange={(e) => updateSection(index, "actionLabel", e.target.value)} value={section.actionLabel || ""} /></label>
                  <label className="admin-field"><span>ACTION DESTINATION</span><input onChange={(e) => updateSection(index, "actionTo", e.target.value)} placeholder={DEFAULT_HOMEPAGE_SECTIONS.find((entry) => entry.key === section.key)?.actionTo || "/"} value={section.actionTo || ""} /></label>
                </div>
                <label className="admin-field">
                  <span>SECTION DESCRIPTION</span>
                  <textarea onChange={(e) => updateSection(index, "description", e.target.value)} rows="2" value={section.description || ""} />
                </label>
              </li>
            ))}
          </ol>

          <div className="content-form__actions">
            <button className="admin-button" disabled={saving || !canSave} type="submit">
              {saving ? "Saving…" : "Save hero & sections"}
            </button>
            {!canSave && <span className="content-form__note">You need homepage create/edit permission to save.</span>}
          </div>
        </form>
      )}
    </section>
  );
}
