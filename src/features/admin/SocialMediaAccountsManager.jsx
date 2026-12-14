import { useMemo, useState } from "react";
import { SOCIAL_PLATFORMS, safeHttpsUrl } from "../../data/siteSettingsMapping.js";
import { findDuplicateSocialUrls } from "./settingsValidation.js";

const emptyDraft = { platform: "instagram", label: "", href: "", isActive: true };

function platformLabel(id) {
  return SOCIAL_PLATFORMS.find((platform) => platform.id === id)?.label || "Custom";
}

function withOrder(accounts) {
  return accounts.map((account, index) => ({ ...account, displayOrder: index }));
}

function validateDraft(draft) {
  const errors = {};
  if (!draft.platform || !SOCIAL_PLATFORMS.some((platform) => platform.id === draft.platform)) {
    errors.platform = "Choose a platform.";
  }
  if (!String(draft.label || "").trim()) {
    errors.label = "Display name is required.";
  } else if (String(draft.label).trim().length > 80) {
    errors.label = "Display names must be 80 characters or fewer.";
  }
  if (!String(draft.href || "").trim()) {
    errors.href = "Profile URL is required.";
  } else if (!safeHttpsUrl(draft.href)) {
    errors.href = "Use a valid HTTPS profile URL without embedded credentials. Unsafe schemes such as javascript: are not allowed.";
  }
  return errors;
}

export default function SocialMediaAccountsManager({ accounts = [], onChange }) {
  const [draft, setDraft] = useState(emptyDraft);
  const [editingIndex, setEditingIndex] = useState(null);
  const [draftErrors, setDraftErrors] = useState({});
  const [draftWarning, setDraftWarning] = useState("");
  const duplicateWarnings = useMemo(() => findDuplicateSocialUrls(accounts), [accounts]);

  function updateDraft(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    setDraftErrors((current) => (current[field] ? { ...current, [field]: "" } : current));
    setDraftWarning("");
  }

  function resetDraft() {
    setDraft(emptyDraft);
    setEditingIndex(null);
    setDraftErrors({});
    setDraftWarning("");
  }

  function submitDraft(event) {
    if (event) event.preventDefault();
    const errors = validateDraft(draft);
    setDraftErrors(errors);
    if (Object.keys(errors).length) return;
    const normalizedHref = safeHttpsUrl(draft.href);
    const candidate = {
      platform: draft.platform,
      label: String(draft.label).trim(),
      href: normalizedHref,
      isActive: draft.isActive !== false,
    };
    const others = editingIndex === null ? accounts : accounts.filter((_, index) => index !== editingIndex);
    const isDuplicate = others.some((account) => safeHttpsUrl(account.href) === normalizedHref);
    setDraftWarning(isDuplicate ? "Warning: this profile URL is already used by another account. It can still be saved." : "");
    const nextAccounts = editingIndex === null
      ? withOrder([...accounts, candidate])
      : withOrder(accounts.map((account, index) => (index === editingIndex ? candidate : account)));
    onChange(nextAccounts);
    resetDraft();
    if (isDuplicate) {
      setDraftWarning("Warning: duplicate profile URL. It can still be saved.");
    }
  }

  function startEdit(index) {
    const account = accounts[index];
    if (!account) return;
    setDraft({
      platform: account.platform || "custom",
      label: account.label || "",
      href: account.href || "",
      isActive: account.isActive !== false,
    });
    setEditingIndex(index);
    setDraftErrors({});
    setDraftWarning("");
  }

  function removeAccount(index) {
    const account = accounts[index];
    const name = account?.label || platformLabel(account?.platform);
    if (!window.confirm(`Delete the ${name} social media account? This will be removed when you save website settings.`)) return;
    onChange(withOrder(accounts.filter((_, itemIndex) => itemIndex !== index)));
    if (editingIndex === index) resetDraft();
    else if (editingIndex !== null && editingIndex > index) setEditingIndex(editingIndex - 1);
  }

  function moveAccount(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= accounts.length) return;
    const next = [...accounts];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange(withOrder(next));
    if (editingIndex === index) setEditingIndex(target);
    else if (editingIndex === target) setEditingIndex(index);
  }

  function toggleActive(index) {
    onChange(withOrder(accounts.map((account, itemIndex) => (
      itemIndex === index ? { ...account, isActive: account.isActive === false } : account
    ))));
  }

  return (
    <div className="social-accounts-manager">
      <div className="social-accounts-manager__list" aria-label="Social media accounts">
        {accounts.length === 0 ? (
          <p className="content-note">No social media accounts yet. Add the station&apos;s first account below.</p>
        ) : accounts.map((account, index) => (
          <div className="social-account-row" key={`${account.platform}-${account.href}-${index}`}>
            <div className="social-account-row__main">
              <span className="social-account-row__platform">{platformLabel(account.platform)}</span>
              <span className="social-account-row__label">{account.label}</span>
              <span className="social-account-row__href">{account.href}</span>
              <span className={account.isActive === false ? "social-account-row__status is-inactive" : "social-account-row__status"}>
                {account.isActive === false ? "Inactive" : "Active"}
              </span>
            </div>
            <div className="social-account-row__actions">
              <button className="admin-text-button" onClick={() => moveAccount(index, -1)} disabled={index === 0} type="button">Move up</button>
              <button className="admin-text-button" onClick={() => moveAccount(index, 1)} disabled={index === accounts.length - 1} type="button">Move down</button>
              <button className="admin-text-button" onClick={() => startEdit(index)} type="button">Edit</button>
              <button className="admin-text-button" onClick={() => toggleActive(index)} type="button">{account.isActive === false ? "Activate" : "Deactivate"}</button>
              <button className="admin-text-button social-account-row__delete" onClick={() => removeAccount(index)} type="button">Delete</button>
            </div>
          </div>
        ))}
      </div>

      {duplicateWarnings.length > 0 && (
        <p className="content-note social-accounts-manager__warning" role="status">
          {duplicateWarnings.join(" ")} Duplicate URLs are allowed but please check they are intentional.
        </p>
      )}

      <div className="social-account-form" onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); submitDraft(event); } }}>
        <label className="admin-field">
          <span>PLATFORM</span>
          <select onChange={(event) => updateDraft("platform", event.target.value)} value={draft.platform}>
            {SOCIAL_PLATFORMS.map((platform) => (
              <option key={platform.id} value={platform.id}>{platform.label}</option>
            ))}
          </select>
          {draftErrors.platform && <span className="content-form__error" role="alert">{draftErrors.platform}</span>}
        </label>
        <label className="admin-field">
          <span>DISPLAY NAME</span>
          <input
            maxLength={80}
            onChange={(event) => updateDraft("label", event.target.value)}
            placeholder="BlacqVibes Radio"
            type="text"
            value={draft.label}
          />
          {draftErrors.label && <span className="content-form__error" role="alert">{draftErrors.label}</span>}
        </label>
        <label className="admin-field settings-form__wide">
          <span>PROFILE URL</span>
          <input
            autoComplete="url"
            onChange={(event) => updateDraft("href", event.target.value)}
            placeholder="https://www.instagram.com/blacqvibes_radio/"
            type="url"
            value={draft.href}
          />
          {draftErrors.href && <span className="content-form__error" role="alert">{draftErrors.href}</span>}
        </label>
        <label className="social-account-form__active">
          <input
            checked={draft.isActive !== false}
            onChange={(event) => updateDraft("isActive", event.target.checked)}
            type="checkbox"
          />
          <span>Active (shown publicly)</span>
        </label>
        {draftWarning && <p className="content-note settings-form__wide" role="status">{draftWarning}</p>}
        <div className="social-account-form__actions">
          {editingIndex !== null && (
            <button className="admin-text-button" onClick={resetDraft} type="button">Cancel edit</button>
          )}
          <button className="admin-button" onClick={submitDraft} type="button">{editingIndex === null ? "Add account" : "Save account"}</button>
        </div>
      </div>
    </div>
  );
}
