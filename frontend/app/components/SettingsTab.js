"use client";
import { useEffect, useState } from "react";
import { CheckIcon, MailIcon, RefreshIcon, SpinnerIcon } from "./Icons";

function toFormState(s) {
  return {
    sender_name: s?.sender_name || "",
    sender_company: s?.sender_company || "",
    sender_tagline: s?.sender_tagline || "",
    sender_website: s?.sender_website || "",
    sender_phone: s?.sender_phone || "",
    sender_services: s?.sender_services || "",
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
  onSave,
  onClear,
  onAddSuppression,
  onRemoveSuppression,
  onBackToWorkspace,
}) {
  const [form, setForm] = useState(() => toFormState(settings));
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [suppressInput, setSuppressInput] = useState("");
  const [suppressBusy, setSuppressBusy] = useState(false);

  useEffect(() => {
    setForm(toFormState(settings));
  }, [settings]);

  function update(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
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
    setSaving(true);
    await onSave(form);
    setSaving(false);
  }

  async function handleClear() {
    const resetData = await onClear();
    setForm(toFormState(resetData));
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

  return (
    <div className="settings-wrap">
      <div className="settings-card">
        <div className="settings-head">
          <div>
            <h1 className="settings-title">Gmail &amp; Sender Settings</h1>
            <p className="settings-sub">
              {authenticated && user?.email
                ? `Signed in with Google as ${user.email}. Your Gmail refresh token is encrypted at rest and stored per user.`
                : "Connect your own Gmail account with Google OAuth 2.0 to send outreach directly through the Gmail API."}
            </p>
          </div>
          <div className="footer-group">
            {authenticated && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onLogout}
              >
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
                      : "Authorize LeadMail via Google OAuth 2.0 to send emails from your own Gmail address. LeadMail requests only identity and gmail.send permissions."}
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

        <form onSubmit={handleSubmit}>
          <div className="settings-section">
            <div className="settings-section-head">
              <h2>2. Sender Signature &amp; Company Profile (Optional)</h2>
              <span className="field-note">
                {authenticated ? "Stored per user in Redis" : "Connect Gmail first to save"}
              </span>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="set-name">Your Name</label>
                <input
                  id="set-name"
                  type="text"
                  className="input"
                  placeholder="e.g. Sarah Jenkins"
                  value={form.sender_name}
                  onChange={(e) => update("sender_name", e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="set-company">Company Name</label>
                <input
                  id="set-company"
                  type="text"
                  className="input"
                  placeholder="e.g. Northstar Digital"
                  value={form.sender_company}
                  onChange={(e) => update("sender_company", e.target.value)}
                />
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="set-tagline">Tagline / Role</label>
                <input
                  id="set-tagline"
                  type="text"
                  className="input"
                  placeholder="e.g. Web & Local SEO Studio"
                  value={form.sender_tagline}
                  onChange={(e) => update("sender_tagline", e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="set-phone">Phone</label>
                <input
                  id="set-phone"
                  type="text"
                  className="input"
                  placeholder="+1 (555) 234-5678"
                  value={form.sender_phone}
                  onChange={(e) => update("sender_phone", e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="set-web">Website</label>
              <input
                id="set-web"
                type="text"
                className="input"
                placeholder="https://yourcompany.com"
                value={form.sender_website}
                onChange={(e) => update("sender_website", e.target.value)}
              />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="set-services">Services Offered</label>
              <input
                id="set-services"
                type="text"
                className="input"
                placeholder="e.g. Website redesign, Local SEO, E-commerce setup"
                value={form.sender_services}
                onChange={(e) => update("sender_services", e.target.value)}
              />
            </div>
          </div>

          <div className="settings-footer">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!authenticated}
              onClick={handleClear}
            >
              Reset profile
            </button>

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
                  Save profile
                </>
              )}
            </button>
          </div>
        </form>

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
      </div>
    </div>
  );
}
