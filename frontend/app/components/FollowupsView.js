"use client";
import { useCallback, useEffect, useState } from "react";
import { SpinnerIcon } from "./Icons";

function fmtDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function daysSince(iso) {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
}

export default function FollowupsView({
  csrfToken,
  senderSettings,
  preselected = null,
  onClearPreselected,
  onOpenConversation,
  onToast,
  onRefreshCounts,
}) {
  const [settings, setSettings] = useState({
    first_followup_days: 3,
    second_followup_days: 7,
    max_followups: 2,
  });
  const [conversations, setConversations] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  // Bulk draft review state
  const [generating, setGenerating] = useState(false);
  const [drafts, setDrafts] = useState(null);
  const [sending, setSending] = useState(false);
  const [sendSummary, setSendSummary] = useState(null);

  const authHeaders = (extra = {}) => ({
    ...extra,
    ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
  });

  const loadFollowups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/followups${showAll ? "?all=1" : ""}`, {
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.settings) setSettings(data.settings);
        setConversations(data.conversations || []);
      }
    } finally {
      setLoading(false);
    }
  }, [showAll]);

  useEffect(() => {
    loadFollowups();
  }, [loadFollowups]);

  useEffect(() => {
    if (Array.isArray(preselected) && preselected.length > 0) {
      generateDraftsFor(preselected);
      onClearPreselected?.();
    }
  }, [preselected]);

  async function handleSaveSettings(e) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/followups", {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify(settings),
      });
      if (res.ok) {
        onToast?.("Follow-up timing saved");
        loadFollowups();
      }
    } finally {
      setSavingSettings(false);
    }
  }

  async function generateDraftsFor(targetList) {
    const eligible = targetList.filter(
      (c) =>
        !c.last_received_at &&
        c.conversation_status !== "closed" &&
        c.conversation_status !== "unsubscribed" &&
        c.conversation_status !== "replied"
    );
    if (eligible.length === 0) {
      onToast?.("No eligible unanswered conversations to follow up.", "error");
      return;
    }

    setGenerating(true);
    setSendSummary(null);
    const created = [];
    for (const conv of eligible) {
      try {
        const detailRes = await fetch(`/api/conversations/${encodeURIComponent(conv.id)}`, {
          credentials: "include",
        });
        const detail = detailRes.ok ? await detailRes.json() : { messages: [] };
        const aiRes = await fetch("/api/generate-followup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversation: conv,
            messages: (detail.messages || []).map((m) => ({
              direction: m.direction,
              message_type: m.message_type,
              sender_email: m.sender_email,
              subject: m.subject,
              body_text: m.body_text,
              timestamp: m.sent_at || m.received_at || m.created_at || "",
            })),
            sender_profile: senderSettings || {},
            days_since_last_sent: daysSince(conv.last_sent_at),
            followup_number: Number(conv.followup_count || 0) + 1,
          }),
        });
        const aiData = await aiRes.json().catch(() => ({}));
        if (aiRes.ok && aiData.body) {
          created.push({
            conversationId: conv.id,
            company_name: conv.company_name,
            recipient_email: conv.recipient_email,
            subject: aiData.subject || `Re: ${conv.subject}`,
            body: aiData.body,
          });
        }
      } catch {
        // Skip failed draft silently in batch; user sees generated count
      }
    }
    setGenerating(false);
    if (created.length === 0) {
      onToast?.("Could not generate follow-up drafts. Check Python AI backend.", "error");
      return;
    }
    setDrafts(created);
    onToast?.(`${created.length} personalized follow-up draft(s) ready for review.`);
  }

  async function sendApprovedDrafts() {
    if (!drafts || drafts.length === 0) return;
    setSending(true);
    try {
      const res = await fetch("/api/followups/bulk-send", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({ drafts }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Bulk send failed.");
      setSendSummary(data.summary);
      setDrafts(null);
      setSelectedIds([]);
      await loadFollowups();
      onRefreshCounts?.();
      onToast?.(
        `Sent ${data.summary.sent}, skipped ${data.summary.skipped}, failed ${data.summary.failed}`
      );
    } catch (err) {
      onToast?.(err.message, "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>Follow-ups</h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ink-muted)" }}>
            Generate personalized follow-ups for unanswered conversations. Nothing is sent without your review and confirmation.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {selectedIds.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={generating}
              onClick={() =>
                generateDraftsFor(conversations.filter((c) => selectedIds.includes(c.id)))
              }
            >
              Bulk Follow-up ({selectedIds.length})
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={generating || conversations.length === 0}
            onClick={() => generateDraftsFor(conversations)}
          >
            {generating ? (
              <>
                <SpinnerIcon size={13} />
                Generating Drafts…
              </>
            ) : (
              `Bulk Follow-up All Eligible (${conversations.length})`
            )}
          </button>
        </div>
      </div>

      {/* Configurable Timing */}
      <form
        onSubmit={handleSaveSettings}
        style={{
          background: "#fff",
          border: "1px solid #E2E8F0",
          borderRadius: 10,
          padding: "14px 18px",
          display: "flex",
          gap: 16,
          alignItems: "flex-end",
          flexWrap: "wrap",
        }}
      >
        <div className="field" style={{ marginBottom: 0, width: 150 }}>
          <label htmlFor="fu-first">First follow-up (days)</label>
          <input
            id="fu-first"
            type="number"
            min={1}
            max={60}
            className="input"
            value={settings.first_followup_days}
            onChange={(e) => setSettings((s) => ({ ...s, first_followup_days: Number(e.target.value) }))}
          />
        </div>
        <div className="field" style={{ marginBottom: 0, width: 160 }}>
          <label htmlFor="fu-second">Next follow-up (days)</label>
          <input
            id="fu-second"
            type="number"
            min={1}
            max={90}
            className="input"
            value={settings.second_followup_days}
            onChange={(e) => setSettings((s) => ({ ...s, second_followup_days: Number(e.target.value) }))}
          />
        </div>
        <div className="field" style={{ marginBottom: 0, width: 130 }}>
          <label htmlFor="fu-max">Max follow-ups</label>
          <input
            id="fu-max"
            type="number"
            min={1}
            max={10}
            className="input"
            value={settings.max_followups}
            onChange={(e) => setSettings((s) => ({ ...s, max_followups: Number(e.target.value) }))}
          />
        </div>
        <button type="submit" className="btn btn-secondary btn-sm" disabled={savingSettings}>
          {savingSettings ? "Saving…" : "Save Timing"}
        </button>
        <label style={{ marginLeft: "auto", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => setShowAll(e.target.checked)}
          />
          Show upcoming (not yet due)
        </label>
      </form>

      {sendSummary && (
        <div style={{ padding: "10px 14px", borderRadius: 8, background: "#F0FDF4", border: "1px solid #BBF7D0", fontSize: 13, color: "#166534" }}>
          Bulk follow-up complete: <strong>{sendSummary.sent}</strong> sent ·{" "}
          <strong>{sendSummary.skipped}</strong> skipped ·{" "}
          <strong>{sendSummary.failed}</strong> failed (of {sendSummary.total}).
        </div>
      )}

      {/* Draft Review Panel */}
      {drafts && (
        <div
          style={{
            background: "#fff",
            border: "1px solid #93C5FD",
            borderRadius: 10,
            padding: 18,
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
              Review {drafts.length} Personalized Follow-up Draft{drafts.length === 1 ? "" : "s"}
            </h3>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" disabled={sending} onClick={() => setDrafts(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={sending || drafts.length === 0} onClick={sendApprovedDrafts}>
                {sending ? "Sending…" : `Confirm & Send ${drafts.length}`}
              </button>
            </div>
          </div>

          {drafts.map((d, idx) => (
            <div
              key={d.conversationId}
              style={{
                border: "1px solid #E2E8F0",
                borderRadius: 8,
                padding: 12,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
                <span>
                  <strong>{d.company_name || d.recipient_email}</strong> ({d.recipient_email})
                </span>
                <button
                  type="button"
                  className="link-btn"
                  style={{ color: "#B91C1C", fontSize: 12 }}
                  onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
                >
                  Remove
                </button>
              </div>
              <input
                type="text"
                className="input"
                value={d.subject}
                onChange={(e) =>
                  setDrafts((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, subject: e.target.value } : item))
                  )
                }
              />
              <textarea
                className="textarea"
                style={{ minHeight: 110 }}
                value={d.body}
                onChange={(e) =>
                  setDrafts((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, body: e.target.value } : item))
                  )
                }
              />
            </div>
          ))}
        </div>
      )}

      {/* Eligible Table */}
      <div style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 10, overflowX: "auto" }}>
        {loading ? (
          <div style={{ padding: 32, textAlign: "center", color: "var(--ink-muted)" }}>
            <SpinnerIcon size={15} /> Loading eligible follow-ups…
          </div>
        ) : conversations.length === 0 ? (
          <div style={{ padding: 36, textAlign: "center", fontSize: 13.5, color: "var(--ink-muted)" }}>
            {showAll
              ? "No unanswered conversations awaiting follow-up."
              : "No follow-ups are due right now. Toggle 'Show upcoming' to see scheduled conversations."}
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left" }}>
                <th style={{ padding: "10px 12px", width: 36 }}>
                  <input
                    type="checkbox"
                    checked={conversations.length > 0 && conversations.every((c) => selectedIds.includes(c.id))}
                    onChange={() => {
                      const all = conversations.every((c) => selectedIds.includes(c.id));
                      setSelectedIds(all ? [] : conversations.map((c) => c.id));
                    }}
                  />
                </th>
                <th style={{ padding: "10px 12px" }}>Recipient</th>
                <th style={{ padding: "10px 12px" }}>Company</th>
                <th style={{ padding: "10px 12px" }}>Original Subject</th>
                <th style={{ padding: "10px 12px" }}>Days Since</th>
                <th style={{ padding: "10px 12px" }}>Follow-ups</th>
                <th style={{ padding: "10px 12px" }}>Next Due</th>
                <th style={{ padding: "10px 12px" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {conversations.map((c) => (
                <tr key={c.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "10px 12px" }}>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(c.id)}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                        )
                      }
                    />
                  </td>
                  <td style={{ padding: "10px 12px" }}>{c.recipient_email}</td>
                  <td style={{ padding: "10px 12px" }}>{c.company_name || "—"}</td>
                  <td style={{ padding: "10px 12px" }}>{c.subject || "(No subject)"}</td>
                  <td style={{ padding: "10px 12px" }}>{daysSince(c.last_sent_at)}d</td>
                  <td style={{ padding: "10px 12px" }}>{c.followup_count} / {settings.max_followups}</td>
                  <td style={{ padding: "10px 12px" }}>{fmtDate(c.next_followup_at)}</td>
                  <td style={{ padding: "10px 12px" }}>
                    <button
                      type="button"
                      className="link-btn"
                      style={{ fontSize: 12 }}
                      onClick={() => onOpenConversation(c.id)}
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
