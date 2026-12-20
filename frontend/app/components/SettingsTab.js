"use client";
import { useEffect, useRef, useState } from "react";
import {
  MAX_IMPORT_FILE_BYTES,
  NICHE_OPTIONS,
  PROFILE_LIMITS,
  PROFILE_SCHEMA_VERSION,
  TONE_OPTIONS,
  normalizeProfile,
  parseImportedProfileJson,
  validateProfile,
} from "../../lib/profile";
import { CheckIcon, MailIcon, RefreshIcon, SpinnerIcon } from "./Icons";

const PRESET_NICHES = NICHE_OPTIONS.filter((n) => n !== "Other");

function initUiFromSettings(s) {
  const norm = normalizeProfile(s || {});
  const isPreset = !norm.niche || PRESET_NICHES.includes(norm.niche);
  return {
    form: norm,
    nicheSelect: isPreset ? norm.niche : "Other",
    nicheOther: isPreset ? "" : norm.niche,
  };
}

export default function SettingsTab({
  authenticated,
  user,
  settings,
  gmailStatus,
  usage,
  suppressed = [],
  oauthNotice,
  onClearOauthNotice,
  onConnectGmail,
  onDisconnectGmail,
  onVerifyGmail,
  onLogout,
  onDeleteAccount,
  onSave,
  onCleanupLegacy,
  onResetAll,
  onMergeSuppressions,
  onAddSuppression,
  onRemoveSuppression,
  onBackToWorkspace,
  versionInfo,
  hideGmailSection = false,
  fullWidth = false,
  csrfToken = "",
}) {
  const initial = initUiFromSettings(settings);
  const [form, setForm] = useState(initial.form);
  const [nicheSelect, setNicheSelect] = useState(initial.nicheSelect);
  const [nicheOther, setNicheOther] = useState(initial.nicheOther);
  const [fieldErrors, setFieldErrors] = useState({});
  const [tagDraft, setTagDraft] = useState("");
  const [linkDraft, setLinkDraft] = useState("");
  const [includeSuppressionExport, setIncludeSuppressionExport] = useState(false);

  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState(null);
  const [importError, setImportError] = useState("");
  const [pendingImport, setPendingImport] = useState(null);
  const [importing, setImporting] = useState(false);

  const [suppressInput, setSuppressInput] = useState("");
  const [suppressBusy, setSuppressBusy] = useState(false);

  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [cleaningLegacy, setCleaningLegacy] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState(null);

  const importInputRef = useRef(null);

  useEffect(() => {
    const synced = initUiFromSettings(settings);
    setForm(synced.form);
    setNicheSelect(synced.nicheSelect);
    setNicheOther(synced.nicheOther);
    setFieldErrors({});
  }, [settings]);

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setSaveFeedback(null);
  }

  function handleNicheSelectChange(value) {
    setNicheSelect(value);
    if (value === "Other") {
      updateField("niche", nicheOther);
    } else {
      setNicheOther("");
      updateField("niche", value);
    }
  }

  function handleNicheOtherChange(value) {
    setNicheOther(value);
    updateField("niche", value);
  }

  function addTag() {
    const clean = tagDraft.trim().slice(0, PROFILE_LIMITS.expertise_tag_len);
    if (!clean) return;
    if (form.expertise_tags.length >= PROFILE_LIMITS.expertise_tags_max) {
      setFieldErrors((p) => ({
        ...p,
        expertise_tags: `Maximum ${PROFILE_LIMITS.expertise_tags_max} expertise tags allowed.`,
      }));
      return;
    }
    if (form.expertise_tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTagDraft("");
      return;
    }
    updateField("expertise_tags", [...form.expertise_tags, clean]);
    setTagDraft("");
  }

  function removeTag(idx) {
    updateField(
      "expertise_tags",
      form.expertise_tags.filter((_, i) => i !== idx)
    );
  }

  function addLink() {
    const clean = linkDraft.trim().slice(0, PROFILE_LIMITS.portfolio_link_len);
    if (!clean) return;
    if (form.portfolio_links.length >= PROFILE_LIMITS.portfolio_links_max) {
      setFieldErrors((p) => ({
        ...p,
        portfolio_links: `Maximum ${PROFILE_LIMITS.portfolio_links_max} portfolio links allowed.`,
      }));
      return;
    }
    try {
      const parsed = new URL(clean);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("bad protocol");
      }
    } catch {
      setFieldErrors((p) => ({
        ...p,
        portfolio_links: "Portfolio link must be a valid http:// or https:// URL.",
      }));
      return;
    }
    if (!form.portfolio_links.includes(clean)) {
      updateField("portfolio_links", [...form.portfolio_links, clean]);
    }
    setLinkDraft("");
  }

  function removeLink(idx) {
    updateField(
      "portfolio_links",
      form.portfolio_links.filter((_, i) => i !== idx)
    );
  }

  async function handleConnect() {
    setConnecting(true);
    setVerifyResult(null);
    onClearOauthNotice?.();
    await onConnectGmail();
    setConnecting(false);
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    setVerifyResult(null);
    onClearOauthNotice?.();
    await onDisconnectGmail();
    setDisconnecting(false);
  }

  async function handleVerify() {
    setVerifying(true);
    setVerifyResult(null);
    const res = await onVerifyGmail();
    setVerifyResult(res);
    setVerifying(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaveFeedback(null);

    const { valid, errors, profile } = validateProfile(form, { requireCore: true });
    if (!valid) {
      setFieldErrors(errors);
      setSaveFeedback({
        ok: false,
        message: Object.values(errors)[0] || "Please fix the highlighted fields.",
      });
      return;
    }

    setSaving(true);
    const res = await onSave(profile);
    setSaving(false);
    if (res?.ok && res?.saved) {
      const synced = initUiFromSettings(res.saved);
      setForm(synced.form);
      setNicheSelect(synced.nicheSelect);
      setNicheOther(synced.nicheOther);
      setSaveFeedback({
        ok: true,
        message: res.personaWarning
          ? `Saved (${res.personaWarning})`
          : "Saved & verified in Redis.",
      });
    } else {
      if (res?.errors) setFieldErrors(res.errors);
      setSaveFeedback({
        ok: false,
        message: res?.message || "Failed to save profile.",
      });
    }
  }

  function handleExport() {
    const { profile } = validateProfile(form, { requireCore: false });
    const envelope = {
      app: "mailcompass",
      type: "sender_profile",
      schema_version: PROFILE_SCHEMA_VERSION,
      exported_at: new Date().toISOString(),
      profile,
    };
    if (includeSuppressionExport) {
      envelope.suppression_list = (suppressed || []).map((item) =>
        typeof item === "string" ? item : item.email
      );
    }

    const jsonText = JSON.stringify(envelope, null, 2);
    const blob = new Blob([jsonText], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const datePart = new Date().toISOString().slice(0, 10);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mailcompass-profile-${datePart}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleImportSelect(e) {
    setImportError("");
    setPendingImport(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".json")) {
      setImportError("Please select a .json file.");
      return;
    }
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setImportError("File is too large (maximum 200 KB allowed).");
      return;
    }

    try {
      const text = await file.text();
      const result = parseImportedProfileJson(text);
      if (!result.valid) {
        setImportError(result.error || "Invalid profile file.");
        return;
      }
      setPendingImport({
        fileName: file.name,
        profile: result.profile,
        suppressionList: result.suppressionList || [],
      });
    } catch {
      setImportError("Could not read the selected file.");
    }
  }

  async function confirmImport() {
    if (!pendingImport) return;
    setImporting(true);
    setImportError("");

    const importedProfile = pendingImport.profile;
    const res = await onSave(importedProfile);
    if (res?.ok && pendingImport.suppressionList.length > 0 && onMergeSuppressions) {
      await onMergeSuppressions(pendingImport.suppressionList);
    }

    setImporting(false);
    if (res?.ok && res?.saved) {
      const synced = initUiFromSettings(res.saved);
      setForm(synced.form);
      setNicheSelect(synced.nicheSelect);
      setNicheOther(synced.nicheOther);
      setFieldErrors({});
      setSaveFeedback({
        ok: true,
        message:
          pendingImport.suppressionList.length > 0
            ? `Saved imported profile & merged ${pendingImport.suppressionList.length} suppression entry(ies).`
            : "Saved imported sender profile.",
      });
      setPendingImport(null);
    } else {
      setImportError(res?.message || "Failed to save imported profile.");
    }
  }

  async function handleAddSuppressed(e) {
    e.preventDefault();
    if (!suppressInput.trim()) return;
    setSuppressBusy(true);
    const ok = await onAddSuppression(suppressInput.trim());
    if (ok) setSuppressInput("");
    setSuppressBusy(false);
  }

  const isConnected = Boolean(gmailStatus?.connected);
  const needsReconnect = Boolean(gmailStatus?.needsReconnect);
  const persona = settings?.persona || null;

  return (
    <div
      className="settings-wrap"
      style={fullWidth ? { maxWidth: "100%", margin: 0, width: "100%" } : undefined}
    >
      <div
        className="settings-card"
        style={
          fullWidth
            ? {
                borderRadius: 12,
                border: "1px solid #C3C5D7",
                background: "#FFFFFF",
              }
            : undefined
        }
      >
        <div className="settings-head">
          <div>
            <h1 className="settings-title">Gmail &amp; Sender Profile</h1>
            <p className="settings-sub">
              {authenticated && user?.email
                ? `Signed in with Google as ${user.email}. Connect your Gmail and define your sender profile for AI outreach.`
                : "Connect your Gmail account and configure your sender profile so every draft matches what you offer."}
            </p>
          </div>
          <div className="footer-group">
            {authenticated && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
                Sign out
              </button>
            )}
            {onBackToWorkspace && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onBackToWorkspace}
              >
                Back to workspace
              </button>
            )}
          </div>
        </div>

        {oauthNotice && (
          <div
            className={oauthNotice.type === "error" ? "alert-bar" : "test-ok-bar"}
            style={{ marginBottom: 18 }}
          >
            <span>{oauthNotice.message}</span>
            {onClearOauthNotice && (
              <button
                type="button"
                className="clear-btn"
                style={{ position: "static" }}
                onClick={onClearOauthNotice}
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {!hideGmailSection && (
        <div
          className="settings-section"
          style={{ marginTop: 0, paddingTop: 0, borderTop: "none" }}
        >
          <div className="settings-section-head">
            <h2>1. Gmail Account Connection</h2>
            <span
              className={`status-indicator ${
                isConnected
                  ? "status-drafted"
                  : needsReconnect
                  ? "status-working"
                  : "status-pending"
              }`}
              style={{ marginTop: 0 }}
            >
              <span className="dot" />
              {isConnected
                ? "Connected"
                : needsReconnect
                ? "Reconnect required"
                : "Not connected"}
            </span>
          </div>

          <div className="gmail-box">
            {isConnected ? (
              <>
                <div className="gmail-box-info">
                  <div className="gmail-address-row">
                    <MailIcon size={15} />
                    <span className="mono-email">{gmailStatus.email}</span>
                  </div>
                  <p className="gmail-hint">
                    Connected via Google OAuth (<code>gmail.send</code> scope). All emails you send
                    use this Gmail account.
                    {usage && (
                      <>
                        {" "}
                        <strong className="tabular">
                          {usage.sentToday} / {usage.dailyLimit}
                        </strong>{" "}
                        sent today.
                      </>
                    )}
                  </p>
                </div>

                <div className="footer-group">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={verifying || disconnecting || connecting}
                    onClick={handleVerify}
                  >
                    {verifying ? (
                      <>
                        <SpinnerIcon size={14} />
                        Checking…
                      </>
                    ) : (
                      "Verify Gmail token"
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={connecting || disconnecting}
                    onClick={handleConnect}
                  >
                    {connecting ? (
                      <>
                        <SpinnerIcon size={14} />
                        Redirecting…
                      </>
                    ) : (
                      <>
                        <RefreshIcon size={13} />
                        Switch Gmail account
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={disconnecting || connecting}
                    onClick={handleDisconnect}
                  >
                    {disconnecting ? "Disconnecting…" : "Disconnect Gmail"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="gmail-box-info">
                  <div className="gmail-address-row">
                    <MailIcon size={15} />
                    <strong>
                      {needsReconnect
                        ? `Authorization expired for ${gmailStatus?.email || "your Gmail"}`
                        : "Connect your Gmail account"}
                    </strong>
                  </div>
                  <p className="gmail-hint">
                    {needsReconnect
                      ? gmailStatus?.lastError ||
                        "Your Google authorization expired or was revoked. Reconnect Gmail to continue sending."
                      : "Authorize MailCompass via Google OAuth 2.0 to send emails from your own Gmail address."}
                  </p>
                </div>

                <div className="footer-group">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={connecting || disconnecting}
                    onClick={handleConnect}
                  >
                    {connecting ? (
                      <>
                        <SpinnerIcon size={14} />
                        Redirecting to Google…
                      </>
                    ) : needsReconnect ? (
                      <>
                        <RefreshIcon size={14} />
                        Reconnect Gmail
                      </>
                    ) : (
                      "Connect Gmail"
                    )}
                  </button>

                  {needsReconnect && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={disconnecting || connecting}
                      onClick={handleDisconnect}
                    >
                      {disconnecting ? "Disconnecting…" : "Disconnect Gmail"}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {verifyResult && (
            <div
              className={verifyResult.ok ? "test-ok-bar" : "alert-bar"}
              style={{ marginTop: 12, marginBottom: 0 }}
            >
              <span>{verifyResult.message}</span>
            </div>
          )}
        </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="settings-section" style={hideGmailSection ? { marginTop: 0, paddingTop: 0, borderTop: "none" } : undefined}>
            <div className="settings-section-head">
              <h2>Sender Profile</h2>
              <span className="field-note">
                {authenticated ? "Saved per user in MySQL" : "Sign in to save"}
              </span>
            </div>

            {settings?.legacy_detected && (
              <div className="warn-bar" style={{ marginBottom: 16 }}>
                <div>
                  <strong>Old settings found. Remove them</strong>
                  {Array.isArray(settings.legacy_keys) && settings.legacy_keys.length > 0 && (
                    <div style={{ fontSize: 12, marginTop: 3 }}>
                      Legacy keys ignored: {settings.legacy_keys.join(", ")}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={cleaningLegacy || !authenticated}
                  onClick={async () => {
                    setCleaningLegacy(true);
                    await onCleanupLegacy?.();
                    setCleaningLegacy(false);
                  }}
                >
                  {cleaningLegacy ? "Removing…" : "Remove old settings"}
                </button>
              </div>
            )}

            <div className="field-grid">
              <div className="field">
                <label htmlFor="prof-name">
                  Full Name * <span>{form.full_name.length}/{PROFILE_LIMITS.full_name}</span>
                </label>
                <input
                  id="prof-name"
                  type="text"
                  maxLength={PROFILE_LIMITS.full_name}
                  className="input"
                  placeholder="e.g. Alex Rivera"
                  value={form.full_name}
                  onChange={(e) => updateField("full_name", e.target.value)}
                />
                {fieldErrors.full_name && <div className="field-err">{fieldErrors.full_name}</div>}
              </div>

              <div className="field">
                <label htmlFor="prof-role">
                  Role / Title * <span>{form.role_title.length}/{PROFILE_LIMITS.role_title}</span>
                </label>
                <input
                  id="prof-role"
                  type="text"
                  maxLength={PROFILE_LIMITS.role_title}
                  className="input"
                  placeholder="e.g. Brand Designer / Account Executive / Consultant"
                  value={form.role_title}
                  onChange={(e) => updateField("role_title", e.target.value)}
                />
                {fieldErrors.role_title && <div className="field-err">{fieldErrors.role_title}</div>}
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="prof-exp">Years of Experience</label>
                <input
                  id="prof-exp"
                  type="text"
                  maxLength={PROFILE_LIMITS.years_experience}
                  className="input"
                  placeholder="e.g. 6 years"
                  value={form.years_experience}
                  onChange={(e) => updateField("years_experience", e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="prof-niche">Niche / Industry</label>
                <select
                  id="prof-niche"
                  className="input"
                  value={nicheSelect}
                  onChange={(e) => handleNicheSelectChange(e.target.value)}
                >
                  <option value="">Select niche or industry…</option>
                  {NICHE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {nicheSelect === "Other" && (
              <div className="field">
                <label htmlFor="prof-niche-other">
                  Custom Niche / Industry <span>{nicheOther.length}/{PROFILE_LIMITS.niche}</span>
                </label>
                <input
                  id="prof-niche-other"
                  type="text"
                  maxLength={PROFILE_LIMITS.niche}
                  className="input"
                  placeholder="Specify your niche or industry"
                  value={nicheOther}
                  onChange={(e) => handleNicheOtherChange(e.target.value)}
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="prof-offer">
                Offer Description *{" "}
                <span>
                  {form.offer_description.length}/{PROFILE_LIMITS.offer_description}
                </span>
              </label>
              <textarea
                id="prof-offer"
                maxLength={PROFILE_LIMITS.offer_description}
                className="textarea"
                style={{ minHeight: 110 }}
                placeholder="Describe in plain words what you sell or do, and how it helps clients."
                value={form.offer_description}
                onChange={(e) => updateField("offer_description", e.target.value)}
              />
              {fieldErrors.offer_description && (
                <div className="field-err">{fieldErrors.offer_description}</div>
              )}
            </div>

            <div className="field">
              <label htmlFor="prof-tag-input">
                Expertise Tags{" "}
                <span>
                  {form.expertise_tags.length}/{PROFILE_LIMITS.expertise_tags_max} tags
                </span>
              </label>
              <div className="suppress-row">
                <input
                  id="prof-tag-input"
                  type="text"
                  maxLength={PROFILE_LIMITS.expertise_tag_len}
                  className="input"
                  placeholder="Type a skill or topic and press Add"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={addTag}
                  disabled={
                    !tagDraft.trim() ||
                    form.expertise_tags.length >= PROFILE_LIMITS.expertise_tags_max
                  }
                >
                  Add tag
                </button>
              </div>
              {form.expertise_tags.length > 0 && (
                <div className="tag-list" style={{ marginTop: 8 }}>
                  {form.expertise_tags.map((tag, idx) => (
                    <span key={`${tag}-${idx}`} className="tag-neutral">
                      {tag}{" "}
                      <button
                        type="button"
                        className="link-btn"
                        style={{ marginLeft: 4, fontSize: 11 }}
                        onClick={() => removeTag(idx)}
                        aria-label={`Remove ${tag}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {fieldErrors.expertise_tags && (
                <div className="field-err">{fieldErrors.expertise_tags}</div>
              )}
            </div>

            <div className="field">
              <label htmlFor="prof-audience">
                Target Audience <span>{form.target_audience.length}/{PROFILE_LIMITS.target_audience}</span>
              </label>
              <input
                id="prof-audience"
                type="text"
                maxLength={PROFILE_LIMITS.target_audience}
                className="input"
                placeholder="e.g. Seed-stage SaaS founders, local dental clinics, mid-market HR teams"
                value={form.target_audience}
                onChange={(e) => updateField("target_audience", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="prof-proof">
                Proof Points <span>{form.proof_points.length}/{PROFILE_LIMITS.proof_points}</span>
              </label>
              <textarea
                id="prof-proof"
                maxLength={PROFILE_LIMITS.proof_points}
                className="textarea textarea-sig"
                placeholder="Past results, notable clients, certifications (only real facts you want referenced)"
                value={form.proof_points}
                onChange={(e) => updateField("proof_points", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="prof-link-input">
                Portfolio / Proof Links{" "}
                <span>
                  {form.portfolio_links.length}/{PROFILE_LIMITS.portfolio_links_max} (http/https only)
                </span>
              </label>
              <div className="suppress-row">
                <input
                  id="prof-link-input"
                  type="url"
                  maxLength={PROFILE_LIMITS.portfolio_link_len}
                  className="input"
                  placeholder="https://yourportfolio.com"
                  value={linkDraft}
                  onChange={(e) => setLinkDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addLink();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={addLink}
                  disabled={
                    !linkDraft.trim() ||
                    form.portfolio_links.length >= PROFILE_LIMITS.portfolio_links_max
                  }
                >
                  Add link
                </button>
              </div>
              {form.portfolio_links.length > 0 && (
                <div className="suppress-list" style={{ marginTop: 8 }}>
                  {form.portfolio_links.map((link, idx) => (
                    <div key={`${link}-${idx}`} className="suppress-item">
                      <span className="mono-email">{link}</span>
                      <button
                        type="button"
                        className="link-btn"
                        style={{ fontSize: 12 }}
                        onClick={() => removeLink(idx)}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {fieldErrors.portfolio_links && (
                <div className="field-err">{fieldErrors.portfolio_links}</div>
              )}
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="prof-tone">Tone</label>
                <select
                  id="prof-tone"
                  className="input"
                  value={form.tone}
                  onChange={(e) => updateField("tone", e.target.value)}
                >
                  {TONE_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="prof-lang">Language</label>
                <input
                  id="prof-lang"
                  type="text"
                  maxLength={PROFILE_LIMITS.language}
                  className="input"
                  placeholder="en"
                  value={form.language}
                  onChange={(e) => updateField("language", e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="prof-cta">
                Preferred CTA <span>{form.preferred_cta.length}/{PROFILE_LIMITS.preferred_cta}</span>
              </label>
              <input
                id="prof-cta"
                type="text"
                maxLength={PROFILE_LIMITS.preferred_cta}
                className="input"
                placeholder="e.g. Happy to share a 2-minute breakdown if helpful"
                value={form.preferred_cta}
                onChange={(e) => updateField("preferred_cta", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="prof-sig">
                Email Signature <span>{form.signature.length}/{PROFILE_LIMITS.signature}</span>
              </label>
              <textarea
                id="prof-sig"
                maxLength={PROFILE_LIMITS.signature}
                className="textarea textarea-sig"
                placeholder={"Alex Rivera\nBrand Designer\nhttps://alexrivera.design"}
                value={form.signature}
                onChange={(e) => updateField("signature", e.target.value)}
              />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="prof-avoid">
                Claims to Avoid <span>{form.claims_to_avoid.length}/{PROFILE_LIMITS.claims_to_avoid}</span>
              </label>
              <textarea
                id="prof-avoid"
                maxLength={PROFILE_LIMITS.claims_to_avoid}
                className="textarea textarea-sig"
                placeholder="Topics, guarantees, or phrases you never want included in drafts"
                value={form.claims_to_avoid}
                onChange={(e) => updateField("claims_to_avoid", e.target.value)}
              />
            </div>

            {persona && (
              <div className="research-box" style={{ marginTop: 18, marginBottom: 0 }}>
                <div className="research-meta" style={{ marginBottom: 8 }}>
                  <strong>Derived AI Persona</strong>
                  <span className="field-note">{persona.niche_category}</span>
                </div>
                {(persona.positioning || persona.one_line_positioning) && (
                  <p style={{ margin: "0 0 8px", fontSize: 13, color: "var(--ink-body)" }}>
                    {persona.positioning || persona.one_line_positioning}
                  </p>
                )}
                {Array.isArray(persona.value_props) && persona.value_props.length > 0 && (
                  <div className="tag-list">
                    {persona.value_props.map((vp, i) => (
                      <span key={i} className="tag-accent">
                        {vp}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {saveFeedback && (
            <div
              className={saveFeedback.ok ? "test-ok-bar" : "alert-bar"}
              style={{ marginTop: 16, marginBottom: 0 }}
            >
              <span>{saveFeedback.message}</span>
            </div>
          )}

          {importError && (
            <div className="alert-bar" style={{ marginTop: 14, marginBottom: 0 }}>
              <span>{importError}</span>
            </div>
          )}

          {pendingImport && (
            <div className="warn-bar" style={{ marginTop: 14, marginBottom: 0 }}>
              <div>
                <strong>Replace your current profile with this file?</strong>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  <span className="mono-email">{pendingImport.fileName}</span>:{" "}
                  {pendingImport.profile.full_name} ({pendingImport.profile.role_title})
                  {pendingImport.profile.niche ? ` · ${pendingImport.profile.niche}` : ""}
                  {pendingImport.suppressionList.length > 0
                    ? ` · ${pendingImport.suppressionList.length} unsubscribe entry(ies)`
                    : ""}
                </div>
              </div>
              <div className="footer-group">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setPendingImport(null)}
                  disabled={importing}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={confirmImport}
                  disabled={importing || !authenticated}
                >
                  {importing ? "Importing…" : "Confirm replace"}
                </button>
              </div>
            </div>
          )}

          <div className="settings-footer" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <label className="check-line" style={{ marginTop: 0 }}>
              <input
                type="checkbox"
                checked={includeSuppressionExport}
                onChange={(e) => setIncludeSuppressionExport(e.target.checked)}
              />
              Include unsubscribe list in export
            </label>

            <div className="footer-group" style={{ justifyContent: "space-between", width: "100%" }}>
              <div className="footer-group">
                <button type="button" className="btn btn-secondary" onClick={handleExport}>
                  Export data
                </button>

                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="sr-only-input"
                  onChange={handleImportSelect}
                />
                  <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!authenticated}
                  onClick={() => importInputRef.current?.click()}
                >
                  Import file
                </button>

                {authenticated && (
                  confirmReset ? (
                    <span className="footer-group">
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={resetting}
                        onClick={async () => {
                          setResetting(true);
                          await onResetAll?.();
                          setResetting(false);
                          setConfirmReset(false);
                          setSaveFeedback({ ok: true, message: "All saved settings deleted from Redis." });
                        }}
                      >
                        {resetting ? "Resetting…" : "Confirm reset"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={resetting}
                        onClick={() => setConfirmReset(false)}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setConfirmReset(true)}
                    >
                      Reset all settings
                    </button>
                  )
                )}
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving || !authenticated}
              >
                {saving ? (
                  <>
                    <SpinnerIcon size={14} />
                    Saving…
                  </>
                ) : (
                  <>
                    <CheckIcon size={14} />
                    Save
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        <div
          style={{
            marginTop: 22,
            paddingTop: 14,
            borderTop: "1px solid var(--border)",
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            fontSize: 12,
            color: "var(--ink-muted)",
          }}
        >
          <span>
            Frontend SHA: <code className="mono-email">{versionInfo?.frontendSha || "…"}</code>
          </span>
          <span>
            Backend SHA: <code className="mono-email">{versionInfo?.backendSha || "…"}</code>
          </span>
          {versionInfo?.cacheVersion && (
            <span>
              Cache: <code className="mono-email">{versionInfo.cacheVersion}</code>
            </span>
          )}
        </div>

        {authenticated && (
          <div className="settings-section">
            <div className="settings-section-head">
              <h2>3. Unsubscribe &amp; Suppression List</h2>
              <span className="field-note">Suppressed recipients are automatically skipped</span>
            </div>

            <form onSubmit={handleAddSuppressed} className="suppress-row">
              <input
                type="email"
                className="input"
                placeholder="Add email to suppress (e.g. optout@company.com)"
                value={suppressInput}
                onChange={(e) => setSuppressInput(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-secondary"
                disabled={suppressBusy || !suppressInput.trim()}
              >
                {suppressBusy ? "Adding…" : "Suppress"}
              </button>
            </form>

            {suppressed.length === 0 ? (
              <p className="gmail-hint" style={{ marginTop: 10 }}>
                No suppressed email addresses yet.
              </p>
            ) : (
              <div className="suppress-list">
                {suppressed.map((item) => (
                  <div key={item.email} className="suppress-item">
                    <div>
                      <span className="mono-email">{item.email}</span>
                      {item.reason && (
                        <span className="field-note" style={{ marginLeft: 8 }}>
                          ({item.reason})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="link-btn"
                      style={{ fontSize: 12 }}
                      onClick={() => onRemoveSuppression(item.email)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {authenticated && (
          <div className="settings-section" style={{ borderColor: "#fecaca" }}>
            <div className="settings-section-head">
              <h2 style={{ color: "#991b1b" }}>4. Account Management &amp; Deletion</h2>
              <span className="field-note">
                Signed in as {user?.email || "your Google account"}
              </span>
            </div>
            <p className="gmail-hint" style={{ marginBottom: 14 }}>
              Set a password for <strong>{user?.email}</strong> so you can also sign in directly with email and password on the login page.
            </p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
              <input
                type="password"
                className="input"
                style={{ maxWidth: 280 }}
                placeholder="New password (min 6 characters)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={savingPassword || newPassword.length < 6}
                onClick={async () => {
                  setSavingPassword(true);
                  setPasswordFeedback(null);
                  try {
                    const r = await fetch("/api/auth/password", {
                      method: "POST",
                      headers: {
                        "Content-Type": "application/json",
                        ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
                      },
                      credentials: "include",
                      body: JSON.stringify({ password: newPassword }),
                    });
                    const j = await r.json().catch(() => ({}));
                    if (!r.ok) throw new Error(j.detail || "Failed to save password");
                    setNewPassword("");
                    setPasswordFeedback({ ok: true, text: "Password saved in database (hashed)." });
                  } catch (err) {
                    setPasswordFeedback({ ok: false, text: err.message });
                  } finally {
                    setSavingPassword(false);
                  }
                }}
              >
                {savingPassword ? "Saving…" : "Save Password"}
              </button>
              {passwordFeedback && (
                <span style={{ fontSize: 12, color: passwordFeedback.ok ? "#065f46" : "#991b1b" }}>
                  {passwordFeedback.text}
                </span>
              )}
            </div>

            <p className="gmail-hint" style={{ marginBottom: 14 }}>
              Permanently delete your MailCompass account, saved sender profile, active sessions, and encrypted Gmail tokens. This action cannot be undone.
            </p>
            {!confirmDeleteAccount ? (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onLogout}
                >
                  Sign out
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setConfirmDeleteAccount(true)}
                >
                  Delete Account
                </button>
              </div>
            ) : (
              <div
                style={{
                  padding: 14,
                  borderRadius: 10,
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <span style={{ fontSize: 13, color: "#991b1b", fontWeight: 600 }}>
                  Are you sure? All your MailCompass data will be permanently deleted.
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={deletingAccount}
                    onClick={() => setConfirmDeleteAccount(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={deletingAccount}
                    onClick={async () => {
                      setDeletingAccount(true);
                      try {
                        await onDeleteAccount?.();
                      } finally {
                        setDeletingAccount(false);
                      }
                    }}
                  >
                    {deletingAccount ? "Deleting…" : "Confirm Permanent Delete"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
