"use client";
import { useEffect, useState } from "react";
import { CheckIcon, SpinnerIcon } from "./Icons";

const SMTP_PRESETS = [
  { id: "gmail", label: "Gmail", host: "smtp.gmail.com", port: 587 },
  { id: "outlook", label: "Outlook / 365", host: "smtp.office365.com", port: 587 },
  { id: "zoho", label: "Zoho Mail", host: "smtp.zoho.com", port: 587 },
];

function toFormState(s) {
  return {
    sender_name: s?.sender_name || "",
    smtp_user: s?.smtp_user || "",
    smtp_pass: s?.smtp_pass || "",
    smtp_host: s?.smtp_host || "smtp.gmail.com",
    smtp_port: s?.smtp_port || 587,
    sender_company: s?.sender_company || "",
    sender_tagline: s?.sender_tagline || "",
    sender_website: s?.sender_website || "",
    sender_phone: s?.sender_phone || "",
    sender_services: s?.sender_services || "",
  };
}

export default function SettingsTab({
  settings,
  onSave,
  onClear,
  onTestSmtp,
  onBackToWorkspace,
}) {
  const [form, setForm] = useState(() => toFormState(settings));
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    setForm(toFormState(settings));
  }, [settings]);

  function update(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setTestResult(null);
  }

  function applyPreset(preset) {
    setForm((prev) => ({
      ...prev,
      smtp_host: preset.host,
      smtp_port: preset.port,
    }));
    setTestResult(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    await onSave({
      ...form,
      smtp_port: Number(form.smtp_port) || 587,
    });
    setSaving(false);
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    const res = await onTestSmtp({
      smtp_user: form.smtp_user,
      smtp_pass: form.smtp_pass,
      smtp_host: form.smtp_host,
      smtp_port: Number(form.smtp_port) || 587,
    });
    setTestResult(res);
    setTesting(false);
  }

  async function handleClear() {
    setTestResult(null);
    const resetData = await onClear();
    setForm(toFormState(resetData));
  }

  const hasAnyPass = Boolean(form.smtp_pass || settings?.has_password);

  const fromPreview = form.smtp_user
    ? form.sender_name
      ? `${form.sender_name} <${form.smtp_user}>`
      : form.smtp_user
    : "Not configured yet";

  return (
    <div className="settings-wrap">
      <form className="settings-card" onSubmit={handleSubmit}>
        <div className="settings-head">
          <div>
            <h1 className="settings-title">Sender &amp; Email Settings</h1>
            <p className="settings-sub">
              Add your email credentials so outgoing messages appear directly from your address.
              Saved to the backend and your browser.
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

        <div className="from-preview-bar">
          <span className="from-preview-label">Recipient sees From:</span>
          <span className="mono-email">{fromPreview}</span>
        </div>

        <div className="settings-section">
          <div className="settings-section-head">
            <h2>1. Outgoing Email (SMTP)</h2>
            <div className="preset-group">
              {SMTP_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`preset-btn${form.smtp_host === p.host ? " active" : ""}`}
                  onClick={() => applyPreset(p)}
                >
                  {p.label}
                </button>
              ))}
            </div>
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
              <label htmlFor="set-email">
                Your Email Address <span>Required for sending</span>
              </label>
              <input
                id="set-email"
                type="email"
                className="input"
                placeholder="you@domain.com"
                value={form.smtp_user}
                onChange={(e) => update("smtp_user", e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="set-pass">
              SMTP / App Password <span>For Gmail, use a 16-char App Password</span>
            </label>
            <div className="pass-wrap">
              <input
                id="set-pass"
                type={showPass ? "text" : "password"}
                className="input"
                placeholder={
                  settings?.has_password && !form.smtp_pass
                    ? "Saved on server (leave blank to keep)"
                    : "Enter your email app password"
                }
                autoComplete="new-password"
                value={form.smtp_pass}
                onChange={(e) => update("smtp_pass", e.target.value)}
              />
              <button
                type="button"
                className="pass-toggle"
                onClick={() => setShowPass((s) => !s)}
              >
                {showPass ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          <div className="field-grid">
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="set-host">SMTP Host</label>
              <input
                id="set-host"
                type="text"
                className="input"
                placeholder="smtp.gmail.com"
                value={form.smtp_host}
                onChange={(e) => update("smtp_host", e.target.value)}
              />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="set-port">SMTP Port</label>
              <input
                id="set-port"
                type="number"
                className="input"
                placeholder="587"
                value={form.smtp_port}
                onChange={(e) => update("smtp_port", e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="settings-section">
          <div className="settings-section-head">
            <h2>2. Signature &amp; Company Profile (Optional)</h2>
            <span className="field-note">Used when drafting emails</span>
          </div>

          <div className="field-grid">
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
          </div>

          <div className="field-grid">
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

        {testResult && (
          <div
            className={testResult.ok ? "test-ok-bar" : "alert-bar"}
            style={{ marginTop: 16, marginBottom: 0 }}
          >
            <span>{testResult.message}</span>
          </div>
        )}

        <div className="settings-footer">
          <div className="footer-group">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={testing || !form.smtp_user || !hasAnyPass}
              onClick={handleTest}
            >
              {testing ? (
                <>
                  <SpinnerIcon size={14} />
                  Testing…
                </>
              ) : (
                "Test SMTP connection"
              )}
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleClear}>
              Reset
            </button>
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? (
              <>
                <SpinnerIcon size={14} />
                Saving…
              </>
            ) : (
              <>
                <CheckIcon size={14} />
                Save settings
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
