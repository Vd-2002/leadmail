"use client";
import { useState } from "react";
import {
  CheckIcon,
  CopyIcon,
  ExternalIcon,
  MailIcon,
  RefreshIcon,
  SendIcon,
  SpinnerIcon,
  TableIcon,
} from "./Icons";
import { countWords, formatFullEmail, formatTimeRemaining } from "./helpers";

export default function ComposerPanel({
  lead,
  mail,
  isBusy,
  isSent,
  isSending,
  gmailStatus,
  onOpenSettings,
  onBackToList,
  onGenerate,
  onPatch,
  onSend,
  onDelete,
  onCopySuccess,
}) {
  const [viewMode, setViewMode] = useState("edit");
  const [showRaw, setShowRaw] = useState(false);
  const [showExtras, setShowExtras] = useState(false);
  const [copied, setCopied] = useState(false);

  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [replyTo, setReplyTo] = useState("");
  const [includeUnsubscribe, setIncludeUnsubscribe] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [attErr, setAttErr] = useState("");

  if (!lead) {
    return (
      <section className="detail-pane">
        <div className="detail-empty">
          <h3>Select a lead</h3>
          <p>
            Choose a row from the list on the left to view spreadsheet details, run web
            research, and draft an email.
          </p>
        </div>
      </section>
    );
  }

  const wordCount = countWords(mail?.body);
  const rawEntries = Object.entries(lead.raw || {}).filter(
    ([, val]) => String(val).trim() !== ""
  );

  async function handleCopy() {
    if (!mail) return;
    const text = `Subject: ${mail.subject}\n\n${formatFullEmail(mail)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onCopySuccess?.();
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  async function handleAttachmentChange(e) {
    setAttErr("");
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    const totalSize = files.reduce((acc, f) => acc + f.size, 0);
    if (totalSize > 6 * 1024 * 1024) {
      setAttErr("Attachments must be under 6 MB total.");
      return;
    }

    const loaded = await Promise.all(
      files.map(
        (file) =>
          new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const result = String(reader.result || "");
              const base64 = result.includes(",") ? result.split(",")[1] : result;
              resolve({
                filename: file.name,
                contentType: file.type || "application/octet-stream",
                size: file.size,
                contentBase64: base64,
              });
            };
            reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
            reader.readAsDataURL(file);
          })
      )
    ).catch((err) => {
      setAttErr(err.message);
      return null;
    });

    if (loaded) {
      setAttachments((prev) => [...prev, ...loaded]);
    }
  }

  const gmailConnected = Boolean(gmailStatus?.connected);
  const needsReconnect = Boolean(gmailStatus?.needsReconnect);

  return (
    <section className="detail-pane">
      <div className="detail-header">
        <div>
          <h2 className="detail-title">{lead.name || lead.email || "Untitled lead"}</h2>
          <div className="detail-meta">
            {lead.email ? (
              <span className="mono-email">{lead.email}</span>
            ) : (
              <span>No email address found</span>
            )}
            {lead.address && (
              <>
                <span>·</span>
                <span>{lead.address}</span>
              </>
            )}
            {lead.expires_at && (
              <>
                <span>·</span>
                <span style={{ color: "var(--ink-muted)" }}>
                  {formatTimeRemaining(lead.expires_at)}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="detail-actions">
          {onBackToList && (
            <button
              type="button"
              className="btn btn-secondary btn-sm mobile-back-btn"
              onClick={onBackToList}
            >
              ← Leads
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => onDelete(lead)}
            >
              Delete
            </button>
          )}
          {rawEntries.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowRaw((s) => !s)}
            >
              <TableIcon size={14} />
              {showRaw ? "Hide row" : "Row data"}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!lead.email || isBusy}
            onClick={() => onGenerate(lead)}
          >
            {isBusy ? (
              <>
                <SpinnerIcon size={14} />
                Researching…
              </>
            ) : mail ? (
              <>
                <RefreshIcon size={14} />
                Regenerate
              </>
            ) : (
              "Research & write email"
            )}
          </button>
        </div>
      </div>

      <div className="detail-body">
        {showRaw && rawEntries.length > 0 && (
          <div className="raw-box">
            <div className="raw-grid">
              {rawEntries.map(([k, v]) => (
                <div key={k}>
                  <div className="raw-key">{k}</div>
                  <div className="raw-val">{v}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {isBusy && !mail && (
          <div className="loading-box">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 12,
                fontSize: 13,
                fontWeight: 500,
                color: "var(--ink-body)",
              }}
            >
              <SpinnerIcon size={14} />
              Looking up website &amp; drafting email…
            </div>
            <div className="skeleton-line" style={{ width: "58%" }} />
            <div className="skeleton-line" style={{ width: "86%" }} />
            <div className="skeleton-line" style={{ width: "72%", marginBottom: 0 }} />
          </div>
        )}

        {!isBusy && !mail && (
          <div className="detail-empty" style={{ padding: "56px 20px" }}>
            <h3>{lead.email ? "No draft yet" : "Missing email address"}</h3>
            <p style={{ marginBottom: lead.email ? 16 : 0 }}>
              {lead.email
                ? "Run web research on this company to identify relevant needs and draft a tailored email."
                : "This row does not contain a valid email address."}
            </p>
            {lead.email && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onGenerate(lead)}
              >
                Research &amp; write email
              </button>
            )}
          </div>
        )}

        {mail && (
          <>
            <div className="research-box">
              <div className="research-meta">
                <div className="research-meta-left">
                  <span>
                    <strong>Business:</strong> {mail.detected_business_type || "Unknown"}
                  </span>
                  <span>·</span>
                  <span>
                    <strong>Confidence:</strong> {mail.confidence || "low"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {mail.research?.site_url && /^https?:\/\//i.test(mail.research.site_url) && (
                    <a
                      href={mail.research.site_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 500 }}
                    >
                      website{mail.research.site_source ? ` (${mail.research.site_source})` : ""}
                      <ExternalIcon size={12} />
                    </a>
                  )}
                  {mail.research && mail.research.site_status !== "ok" && (
                    <span
                      className={
                        mail.research.site_status === "blocked" ||
                        mail.research.site_status === "unreachable"
                          ? "status-indicator status-working"
                          : "status-indicator status-none"
                      }
                      style={{ marginTop: 0 }}
                    >
                      {mail.research.site_url ? "· " : ""}website {mail.research.site_status}
                    </span>
                  )}
                </div>
              </div>

              <div className="research-kv">
                <div className="research-label">Observed needs</div>
                <div className="tag-list">
                  {(mail.detected_needs || []).length > 0 ? (
                    mail.detected_needs.map((n, i) => (
                      <span key={i} className="tag-neutral">
                        {n}
                      </span>
                    ))
                  ) : (
                    <span style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>None noted</span>
                  )}
                </div>

                <div className="research-label">Matched offer</div>
                <div className="tag-list">
                  {mail.matched_offer && mail.matched_offer !== "no_fit" ? (
                    <span className="tag-accent">{mail.matched_offer}</span>
                  ) : mail.matched_offer === "no_fit" || mail.no_fit ? (
                    <span className="tag-neutral">No fit</span>
                  ) : (
                    <span style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>General intro</span>
                  )}
                </div>

                {mail.fit_reason && (
                  <>
                    <div className="research-label">Fit reason</div>
                    <div style={{ fontSize: 12.5, color: "var(--ink-body)", paddingTop: 2 }}>
                      {mail.fit_reason}
                    </div>
                  </>
                )}

                {mail.observation && mail.observation !== "none" && (
                  <>
                    <div className="research-label">Observation</div>
                    <div style={{ fontSize: 12.5, color: "var(--ink-body)", paddingTop: 2 }}>
                      {mail.observation}
                    </div>
                  </>
                )}

                {mail.structured_research?.audience && (
                  <>
                    <div className="research-label">Audience</div>
                    <div style={{ fontSize: 12.5, color: "var(--ink-body)", paddingTop: 2 }}>
                      {mail.structured_research.audience}
                    </div>
                  </>
                )}
              </div>
            </div>

            {mail.no_fit || mail.matched_offer === "no_fit" ? (
              <div className="warn-bar" style={{ marginBottom: 0 }}>
                <div>
                  <strong>No strong fit detected for your profile</strong>
                  <div style={{ fontSize: 13, marginTop: 4 }}>
                    {mail.fit_reason ||
                      mail.no_fit_reason ||
                      "None of your stated offers clearly matched this lead's business."}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isBusy}
                  onClick={() => onGenerate(lead)}
                >
                  Try again
                </button>
              </div>
            ) : (
              <>
                {(mail.needs_review || mail.status === "needs_review") && (
                  <div className="warn-bar" style={{ marginBottom: 16 }}>
                    <div>
                      <strong>Needs review before sending</strong>
                      {Array.isArray(mail.validation_issues) && mail.validation_issues.length > 0 && (
                        <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12.5 }}>
                          {mail.validation_issues.map((iss, idx) => (
                            <li key={idx}>{iss}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}

                <div className="composer-bar">
              <div className="underline-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "edit"}
                  className={`u-tab${viewMode === "edit" ? " active" : ""}`}
                  onClick={() => setViewMode("edit")}
                >
                  Write
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "preview"}
                  className={`u-tab${viewMode === "preview" ? " active" : ""}`}
                  onClick={() => setViewMode("preview")}
                >
                  Preview
                </button>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <button
                  type="button"
                  className="link-btn"
                  style={{ fontSize: 12 }}
                  onClick={() => setShowExtras((s) => !s)}
                >
                  {showExtras ? "Hide CC/BCC & files" : "CC / BCC / Attachments"}
                </button>
                <div className="word-count tabular">{wordCount} words (60–120w)</div>
              </div>
            </div>

            {showExtras && (
              <div className="raw-box" style={{ marginBottom: 16 }}>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="cc-input">CC (comma-separated)</label>
                    <input
                      id="cc-input"
                      type="text"
                      className="input"
                      placeholder="cc@example.com"
                      value={cc}
                      onChange={(e) => setCc(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="bcc-input">BCC (comma-separated)</label>
                    <input
                      id="bcc-input"
                      type="text"
                      className="input"
                      placeholder="bcc@example.com"
                      value={bcc}
                      onChange={(e) => setBcc(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field-grid">
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="replyto-input">Reply-To (optional)</label>
                    <input
                      id="replyto-input"
                      type="email"
                      className="input"
                      placeholder={gmailStatus?.email || "reply@domain.com"}
                      value={replyTo}
                      onChange={(e) => setReplyTo(e.target.value)}
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label htmlFor="att-input">Attachments (optional)</label>
                    <input
                      id="att-input"
                      type="file"
                      multiple
                      className="input"
                      style={{ padding: "5px 8px" }}
                      onChange={handleAttachmentChange}
                    />
                  </div>
                </div>
                {attErr && <div className="alert-bar" style={{ marginTop: 10, marginBottom: 0 }}>{attErr}</div>}
                {attachments.length > 0 && (
                  <div className="tag-list" style={{ marginTop: 10 }}>
                    {attachments.map((att, idx) => (
                      <span key={`${att.filename}-${idx}`} className="tag-neutral">
                        {att.filename}{" "}
                        <button
                          type="button"
                          className="link-btn"
                          style={{ marginLeft: 6, fontSize: 11 }}
                          onClick={() =>
                            setAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={includeUnsubscribe}
                    onChange={(e) => setIncludeUnsubscribe(e.target.checked)}
                  />
                  Include one-click unsubscribe footer &amp; List-Unsubscribe header (may route to Promotions tab)
                </label>
              </div>
            )}

            {viewMode === "edit" ? (
              <div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="subject-input">
                      Subject <span>{(mail.subject || "").length} chars</span>
                    </label>
                    <input
                      id="subject-input"
                      type="text"
                      className="input"
                      value={mail.subject || ""}
                      onChange={(e) => onPatch(lead.id, "subject", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="preview-input">
                      Preview text <span>Inbox snippet</span>
                    </label>
                    <input
                      id="preview-input"
                      type="text"
                      className="input"
                      value={mail.preview_text || ""}
                      onChange={(e) => onPatch(lead.id, "preview_text", e.target.value)}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="greeting-input">Greeting</label>
                  <input
                    id="greeting-input"
                    type="text"
                    className="input"
                    value={mail.greeting || ""}
                    onChange={(e) => onPatch(lead.id, "greeting", e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="body-input">Body</label>
                  <textarea
                    id="body-input"
                    className="textarea"
                    value={mail.body || ""}
                    onChange={(e) => onPatch(lead.id, "body", e.target.value)}
                  />
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="sig-input">Signature</label>
                  <textarea
                    id="sig-input"
                    className="textarea textarea-sig"
                    value={mail.signature || ""}
                    onChange={(e) => onPatch(lead.id, "signature", e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <div className="preview-box">
                <div className="preview-head">
                  <div className="preview-subject">{mail.subject || "(No subject)"}</div>
                  {mail.preview_text && (
                    <div className="preview-snippet">{mail.preview_text}</div>
                  )}
                  {gmailConnected && gmailStatus?.email && (
                    <div className="preview-to">From: {gmailStatus.email}</div>
                  )}
                  <div className="preview-to">To: {lead.email}</div>
                  {cc && <div className="preview-to">Cc: {cc}</div>}
                </div>
                <div className="preview-content">
                  <div>{mail.greeting}</div>
                  <div style={{ marginTop: 14 }}>{mail.body}</div>
                  {mail.signature && <div className="preview-sig">{mail.signature}</div>}
                </div>
              </div>
            )}

            {!gmailConnected && (
              <div className="warn-bar" style={{ marginTop: 16 }}>
                <span>
                  {needsReconnect
                    ? "Your Gmail authorization expired or was revoked. Reconnect Gmail in Settings."
                    : "Connect your Gmail account before sending emails."}
                </span>
                {onOpenSettings && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onOpenSettings}
                  >
                    {needsReconnect ? "Reconnect Gmail" : "Connect Gmail"}
                  </button>
                )}
              </div>
            )}

            <div className="composer-footer">
              <div className="footer-group">
                <button type="button" className="btn btn-secondary" onClick={handleCopy}>
                  {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                  {copied ? "Copied" : "Copy email"}
                </button>
                <a
                  href={`mailto:${lead.email}?subject=${encodeURIComponent(
                    mail.subject || ""
                  )}&body=${encodeURIComponent(formatFullEmail(mail))}`}
                  className="btn btn-secondary"
                >
                  <MailIcon size={14} />
                  Open in mail app
                </a>
              </div>

              <div className="footer-group">
                {gmailConnected && gmailStatus?.email && (
                  <span className="mono-email" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                    From: {gmailStatus.email}
                  </span>
                )}
                {isSent && (
                  <span className="status-indicator status-sent" style={{ marginRight: 6 }}>
                    <span className="dot" />
                    Sent
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isSending || !lead.email}
                  onClick={() =>
                    onSend(lead, mail, {
                      cc,
                      bcc,
                      replyTo,
                      attachments,
                      includeUnsubscribe,
                    })
                  }
                >
                  {isSending ? (
                    <>
                      <SpinnerIcon size={14} />
                      Sending…
                    </>
                  ) : (
                    <>
                      <SendIcon size={14} />
                      {isSent ? "Send again via Gmail" : "Send via Gmail"}
                    </>
                  )}
                </button>
              </div>
            </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
