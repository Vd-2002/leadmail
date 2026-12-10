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
  user,
  settings,
  gmailStatus,
  oauthNotice,
  onClearOauthNotice,
  onConnectGmail,
  onDisconnectGmail,
  onTestGmail,
  onSave,
  onClear,
  onBackToWorkspace,
}) {
  const [form, setForm] = useState(() => toFormState(settings));
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    setForm(toFormState(settings));
  }, [settings]);

  function update(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleConnect() {
    setConnecting(true);
    setTestResult(null);
    onClearOauthNotice?.();
    await onConnectGmail();
    setConnecting(false);
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    setTestResult(null);
    onClearOauthNotice?.();
    await onDisconnectGmail();
    setDisconnecting(false);
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    const res = await onTestGmail();
    setTestResult(res);
    setTesting(false);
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

  const isConnected = Boolean(gmailStatus?.connected);
  const needsReconnect = Boolean(gmailStatus?.needs_reconnect);

  return (
    <div className="settings-wrap">
      <div className="settings-card">
        <div className="settings-head">
          <div>
            <h1 className="settings-title">Gmail &amp; Sender Settings</h1>
            <p className="settings-sub">
              Signed in as <span className="mono-email">{user?.email}</span>. Connect your own
              Gmail account to send outreach directly through the Gmail API.
            </p>
          </div>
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

        <div className="settings-section" style={{ marginTop: 0, paddingTop: 0, borderTop: "none" }}>
          <div className="settings-section-head">
            <h2>1. Gmail Account Connection (Google OAuth 2.0)</h2>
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
                    Emails you send from LeadMail will be delivered via this connected Gmail
                    account.
                  </p>
                </div>

                <div className="footer-group">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={testing || disconnecting || connecting}
                    onClick={handleTest}
                  >
                    {testing ? (
                      <>
                        <SpinnerIcon size={14} />
                        Testing…
                      </>
                    ) : (
                      "Test Gmail connection"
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
                        Switch account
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
                      ? gmailStatus?.last_error ||
                        "Your Google authorization expired or was revoked. Reconnect to resume sending."
                      : "Google authorization is required to send outreach emails through your Gmail account. LeadMail requests only the minimum Gmail send permission."}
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
                      {disconnecting ? "Removing…" : "Disconnect"}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {testResult && (
            <div
              className={testResult.ok ? "test-ok-bar" : "alert-bar"}
              style={{ marginTop: 12, marginBottom: 0 }}
            >
              <span>{testResult.message}</span>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit}>
          <div className="settings-section">
            <div className="settings-section-head">
              <h2>2. Sender Signature &amp; Company Profile</h2>
              <span className="field-note">Used when drafting emails &amp; setting From name</span>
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
            <button type="button" className="btn btn-ghost" onClick={handleClear}>
              Reset profile
            </button>

            <button type="submit" className="btn btn-primary" disabled={saving}>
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
      </div>
    </div>
  );
}
