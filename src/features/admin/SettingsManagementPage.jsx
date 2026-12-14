import { useEffect, useState } from "react";
import { useBlocker } from "react-router-dom";
import { RADIO_STREAM_URL } from "../../config/radio";
import { mapSocialLinksToFields, mapWebsiteSettingsForEditor, normalizeSocialLinksForEditor } from "../../data/siteSettingsMapping.js";
import { useAdminAuth } from "./adminAuthContext";
import { loadSettings, saveRadioSettings, saveWebsiteSettings } from "./settingsManagementRepository.js";
import { isActiveMasterAdmin } from "./settingsValidation.js";
import SocialMediaAccountsManager from "./SocialMediaAccountsManager.jsx";
import "./mix-news-management.css";
import "./settings-management.css";

const defaults = mapWebsiteSettingsForEditor(null);
const blankWebsite = {
  ...defaults,
  ...mapSocialLinksToFields(defaults.social_links),
  socialAccounts: normalizeSocialLinksForEditor(defaults.social_links),
};

export default function SettingsManagementPage() {
  const { profile } = useAdminAuth();
  const [website, setWebsite] = useState(blankWebsite);
  const [savedWebsite, setSavedWebsite] = useState(blankWebsite);
  const [existingSocialLinks, setExistingSocialLinks] = useState([]);
  const [radioStreamUrl, setRadioStreamUrl] = useState("");
  const [savedRadioStreamUrl, setSavedRadioStreamUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [websiteError, setWebsiteError] = useState("");
  const [radioError, setRadioError] = useState("");
  const [websiteNotice, setWebsiteNotice] = useState("");
  const [radioNotice, setRadioNotice] = useState("");
  const [savingWebsite, setSavingWebsite] = useState(false);
  const [savingRadio, setSavingRadio] = useState(false);
  const [reload, setReload] = useState(0);
  const hasUnsavedChanges = JSON.stringify(website) !== JSON.stringify(savedWebsite) || radioStreamUrl !== savedRadioStreamUrl;
  const blocker = useBlocker(hasUnsavedChanges);

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm("You have unsaved Settings changes. Leave this page and discard them?")) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;
    const warnBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    let active = true;
    loadSettings({ fallbackStreamUrl: RADIO_STREAM_URL }).then((result) => {
      if (!active) return;
      setWebsite(result.website);
      setSavedWebsite(result.website);
      setExistingSocialLinks(result.existingSocialLinks);
      setRadioStreamUrl(result.radioStreamUrl);
      setSavedRadioStreamUrl(result.radioStreamUrl);
      setLoadError("");
    }).catch((error) => {
      if (active) setLoadError(error.message || "Could not load settings.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  function updateWebsite(field, value) {
    setWebsite((current) => ({ ...current, [field]: value }));
    setWebsiteError(""); setWebsiteNotice("");
  }

  async function submitWebsite(event) {
    event.preventDefault();
    if (!isActiveMasterAdmin(profile)) { setWebsiteError("Active Master Admin access is required to save website settings."); return; }
    setSavingWebsite(true); setWebsiteError(""); setWebsiteNotice("");
    try {
      const result = await saveWebsiteSettings(website, existingSocialLinks);
      const mapped = mapWebsiteSettingsForEditor(result);
      const nextWebsite = {
        ...mapped,
        ...mapSocialLinksToFields(result.social_links),
        socialAccounts: normalizeSocialLinksForEditor(result.social_links),
      };
      setWebsite(nextWebsite);
      setSavedWebsite(nextWebsite);
      setExistingSocialLinks(result.social_links);
      setWebsiteNotice("Website settings saved.");
    } catch (error) {
      setWebsiteError(error.message || "Could not save website settings.");
    } finally { setSavingWebsite(false); }
  }

  async function submitRadio(event) {
    event.preventDefault();
    if (!isActiveMasterAdmin(profile)) { setRadioError("Active Master Admin access is required to save radio settings."); return; }
    setSavingRadio(true); setRadioError(""); setRadioNotice("");
    try {
      const result = await saveRadioSettings(radioStreamUrl);
      setRadioStreamUrl(result.stream_url || "");
      setSavedRadioStreamUrl(result.stream_url || "");
      setRadioNotice(result.stream_url ? "Radio stream settings saved." : "Radio stream disabled. The public player will show as unavailable.");
    } catch (error) {
      setRadioError(error.message || "Could not save radio settings.");
    } finally { setSavingRadio(false); }
  }

  return (
    <section className="admin-page content-management settings-management">
      <header className="admin-page__heading"><div><span className="admin-eyebrow">CONFIGURATION / STATION</span><h1>Settings</h1><p>Manage public station contact details and radio stream configuration.</p></div><span className="admin-table-tag">website_settings · radio_settings</span></header>
      {hasUnsavedChanges && <p className="settings-unsaved" role="status">Unsaved changes. Save them before leaving this page.</p>}
      {loadError && <div className="admin-alert" role="alert">{loadError}<button className="admin-text-button" onClick={() => { setLoading(true); setReload((value) => value + 1); }} type="button">Retry</button></div>}
      {loading ? <div className="admin-card content-state" role="status">Loading station settings…</div> : loadError ? <div className="admin-card content-state" role="alert"><h2>Settings are unavailable.</h2><p>Retry before editing so unsaved values cannot overwrite current settings.</p><button className="admin-button" onClick={() => { setLoading(true); setReload((value) => value + 1); }} type="button">Retry loading</button></div> : <>
        <section className="admin-card settings-readonly"><span className="admin-eyebrow">STATION IDENTITY</span><h2>BlacqVibes Radio</h2><p>Location: Kenya. The existing database schema has no editable station-name, location, logo or player-configuration columns, so the established public defaults remain in place.</p></section>

        <section className="admin-card settings-panel" aria-labelledby="website-settings-title">
          <div className="settings-panel__intro"><span className="admin-eyebrow">PUBLIC WEBSITE</span><h2 id="website-settings-title">Website settings</h2><p>Saved values are publicly readable settings. Do not enter passwords, tokens or private credentials here.</p></div>
          {websiteNotice && <p className="content-form__message" role="status">{websiteNotice}</p>}
          {websiteError && <p className="content-form__error" role="alert">{websiteError}</p>}
          <form className="settings-form" onSubmit={submitWebsite}>
            <label className="admin-field settings-form__wide"><span>STATION DESCRIPTION</span><textarea onChange={(event) => updateWebsite("station_description", event.target.value)} rows={4} value={website.station_description} /></label>
            <label className="admin-field"><span>CONTACT EMAIL</span><input autoComplete="email" onChange={(event) => updateWebsite("contact_email", event.target.value)} type="email" value={website.contact_email} /></label>
            <label className="admin-field"><span>WHATSAPP PHONE</span><input autoComplete="tel" onChange={(event) => updateWebsite("whatsapp_phone", event.target.value)} type="tel" value={website.whatsapp_phone} /></label>
            <label className="admin-field settings-form__wide"><span>WHATSAPP URL</span><input autoComplete="url" onChange={(event) => updateWebsite("whatsapp_url", event.target.value)} placeholder="https://wa.me/…" type="url" value={website.whatsapp_url} /></label>
            <div className="settings-form__wide social-accounts-section">
              <h3>Social Media Accounts</h3>
              <p className="content-note">Add, edit, reorder, activate or deactivate the station&apos;s social profiles. Only active accounts appear publicly, in the order shown here. Changes are saved when you save the website settings below.</p>
              <SocialMediaAccountsManager
                accounts={Array.isArray(website.socialAccounts) ? website.socialAccounts : []}
                onChange={(socialAccounts) => updateWebsite("socialAccounts", socialAccounts)}
              />
            </div>
            <p className="content-note settings-form__wide">Social accounts are stored in the existing `social_links` JSON array in `website_settings`. Use HTTPS profile URLs only — unsafe schemes and embedded credentials are rejected.</p>
            <div className="content-form__actions settings-form__wide"><button className="admin-button" disabled={savingWebsite} type="submit">{savingWebsite ? "Saving…" : "Save website settings"}</button></div>
          </form>
        </section>

        <section className="admin-card settings-panel" aria-labelledby="radio-settings-title">
          <div className="settings-panel__intro"><span className="admin-eyebrow">RADIO PLAYER</span><h2 id="radio-settings-title">Radio settings</h2><p>The stream URL is public playback configuration, not a server credential. Clearing it disables the live stream.</p></div>
          {radioNotice && <p className="content-form__message" role="status">{radioNotice}</p>}
          {radioError && <p className="content-form__error" role="alert">{radioError}</p>}
          <form className="settings-form settings-form--radio" onSubmit={submitRadio}>
            <label className="admin-field"><span>PUBLIC STREAM URL</span><input autoComplete="url" onChange={(event) => { setRadioStreamUrl(event.target.value); setRadioError(""); setRadioNotice(""); }} placeholder="https://stream.example/live" type="url" value={radioStreamUrl} /></label>
            <p className="content-note">Only HTTP or HTTPS stream URLs are accepted. The existing audio player will use the saved stream and remain unavailable when the value is cleared.</p>
            <div className="content-form__actions"><button className="admin-button" disabled={savingRadio} type="submit">{savingRadio ? "Saving…" : "Save radio settings"}</button></div>
          </form>
        </section>
      </>}
    </section>
  );
}
