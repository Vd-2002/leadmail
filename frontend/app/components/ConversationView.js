"use client";
import { useEffect, useState } from "react";
import { SendIcon, SpinnerIcon } from "./Icons";

function fmtTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

const STATUS_BADGE = {
  awaiting_reply: { label: "Awaiting Reply", bg: "#EFF6FF", color: "#1D4ED8" },
  replied: { label: "Replied", bg: "#F0FDF4", color: "#15803D" },
  followup_due: { label: "Follow-up Due", bg: "#FFFBEB", color: "#B45309" },
  followup_sent: { label: "Follow-up Sent", bg: "#F5F3FF", color: "#6D28D9" },
  closed: { label: "Closed", bg: "#F1F5F9", color: "#475569" },
  unsubscribed: { label: "Unsubscribed", bg: "#FEF2F2", color: "#B91C1C" },
};

export default function ConversationView({
  conversationId,
  csrfToken,
  senderSettings,
  gmailStatus,
  onBack,
  onToast,
  onRefreshCounts,
  onOpenSettings,
}) {
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [draftMode, setDraftMode] = useState("reply"); // reply | followup
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [aiNote, setAiNote] = useState("");
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const authHeaders = (extra = {}) => ({
    ...extra,
    ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
  });

  async function loadThread(markRead = true) {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not load conversation.");
      setConversation(data.conversation);
      setMessages(data.messages || []);
      const baseSub = data.conversation?.subject || "";
      setSubject(baseSub.toLowerCase().startsWith("re:") ? baseSub : `Re: ${baseSub}`);

      if (markRead && data.conversation?.unread_count > 0) {
        await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
          method: "PATCH",
          headers: authHeaders({ "Content-Type": "application/json" }),
          credentials: "include",
          body: JSON.stringify({ isRead: true }),
        }).catch(() => {});
        onRefreshCounts?.();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (conversationId) loadThread(true);
  }, [conversationId]);

  async function handleGenerateAi(kind) {
    if (!conversation) return;
    setDraftMode(kind);
    setGenerating(true);
    setError("");
    setAiNote("");
    try {
      const endpoint = kind === "followup" ? "/api/generate-followup" : "/api/generate-reply";
      const lastSent = conversation.last_sent_at ? new Date(conversation.last_sent_at).getTime() : Date.now();
      const daysSince = Math.max(0, Math.floor((Date.now() - lastSent) / 86400000));

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation,
          messages: messages.map((m) => ({
            direction: m.direction,
            message_type: m.message_type,
            sender_email: m.sender_email,
            subject: m.subject,
            body_text: m.body_text,
            timestamp: m.sent_at || m.received_at || m.created_at || "",
          })),
          sender_profile: senderSettings || {},
          days_since_last_sent: daysSince,
          followup_number: Number(conversation.followup_count || 0) + 1,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "AI generation failed.");
      if (data.subject) setSubject(data.subject);
      setBody(data.body || "");
      setAiNote(
        kind === "followup"
          ? data.angle
            ? `Follow-up angle: ${data.angle}`
            : "Personalized follow-up draft ready for your review."
          : data.intent_summary
          ? `Detected intent: ${data.intent_summary}`
          : "Context-aware AI reply ready for your review."
      );
      onToast?.(kind === "followup" ? "Follow-up draft ready" : "AI reply draft ready");
    } catch (err) {
      setError(err.message);
      onToast?.(err.message, "error");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSend() {
    if (!body.trim()) {
      setError("Please write or generate a message before sending.");
      return;
    }
    if (!gmailStatus?.connected) {
      onToast?.("Connect Gmail in Settings before sending.", "error");
      onOpenSettings?.();
      return;
    }
    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/reply`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({
          subject,
          body,
          messageType: draftMode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Failed to send message.");
      setConversation(data.conversation);
      setMessages(data.messages || []);
      setBody("");
      setAiNote("");
      onRefreshCounts?.();
      onToast?.(draftMode === "followup" ? "Follow-up sent in thread" : "Reply sent in thread");
    } catch (err) {
      setError(err.message);
      onToast?.(err.message, "error");
    } finally {
      setSending(false);
    }
  }

  async function updateState(patch, toastMsg) {
    const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      credentials: "include",
      body: JSON.stringify(patch),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.conversation) {
      setConversation(data.conversation);
      onRefreshCounts?.();
      onToast?.(toastMsg);
    }
  }

  async function handleDelete() {
    const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
      method: "DELETE",
      headers: authHeaders(),
      credentials: "include",
    });
    if (res.ok) {
      onRefreshCounts?.();
      onToast?.("Conversation deleted.");
      onBack?.();
    }
  }

  if (loading) {
    return (
      <div style={{ padding: 32, display: "flex", alignItems: "center", gap: 8, color: "var(--ink-muted)" }}>
        <SpinnerIcon size={16} />
        <span>Loading conversation…</span>
      </div>
    );
  }

  if (!conversation) {
    return (
      <div style={{ padding: 24 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
          ← Back
        </button>
        <p style={{ marginTop: 16, color: "var(--ink-muted)" }}>{error || "Conversation not found."}</p>
      </div>
    );
  }

  const badge = STATUS_BADGE[conversation.conversation_status] || STATUS_BADGE.awaiting_reply;
  const canFollowup =
    !conversation.last_received_at &&
    conversation.conversation_status !== "closed" &&
    conversation.conversation_status !== "unsubscribed" &&
    conversation.conversation_status !== "replied";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onBack}
            style={{ marginBottom: 10 }}
          >
            ← Back
          </button>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>
              {conversation.subject || "(No subject)"}
            </h1>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                padding: "2px 10px",
                borderRadius: 999,
                background: badge.bg,
                color: badge.color,
              }}
            >
              {badge.label}
            </span>
          </div>
          <div style={{ fontSize: 13, color: "var(--ink-muted)", marginTop: 4 }}>
            <strong>{conversation.company_name || conversation.recipient_name || conversation.recipient_email}</strong>
            {" · "}
            {conversation.recipient_email}
            {conversation.company_website ? ` · ${conversation.company_website}` : ""}
            {" · "}
            Follow-ups: {conversation.followup_count}
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => updateState({ isRead: false }, "Marked as unread")}
          >
            Mark as Unread
          </button>
          {conversation.conversation_status !== "closed" && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => updateState({ status: "closed" }, "Conversation closed")}
            >
              Mark as Closed
            </button>
          )}
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => setConfirmDelete(true)}
          >
            Delete
          </button>
        </div>
      </div>

      {error && (
        <div className="alert-bar" role="alert">
          <span>{error}</span>
        </div>
      )}

      {/* Chronological Thread Messages */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {messages.map((m) => {
          const isIncoming = m.direction === "incoming";
          return (
            <div
              key={m.id}
              style={{
                background: isIncoming ? "#F0FDF4" : "#fff",
                border: `1px solid ${isIncoming ? "#BBF7D0" : "#E2E8F0"}`,
                borderRadius: 10,
                padding: "14px 18px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 8,
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ fontSize: 12.5 }}>
                  <span
                    style={{
                      fontWeight: 600,
                      color: isIncoming ? "#15803D" : "#1E40AF",
                      marginRight: 8,
                    }}
                  >
                    {isIncoming
                      ? m.is_auto_reply
                        ? "Auto-Reply"
                        : "Incoming Reply"
                      : m.message_type === "followup"
                      ? "Follow-up Sent"
                      : m.message_type === "reply"
                      ? "Your Reply"
                      : "Initial Outreach"}
                  </span>
                  <span style={{ color: "var(--ink-muted)" }}>
                    {m.sender_email} → {m.recipient_email}
                  </span>
                </div>
                <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                  {fmtTime(m.sent_at || m.received_at || m.created_at)}
                </span>
              </div>
              <div
                style={{
                  whiteSpace: "pre-wrap",
                  fontSize: 14,
                  lineHeight: 1.6,
                  color: "#0F172A",
                }}
              >
                {m.body_text}
              </div>
            </div>
          );
        })}
      </div>

      {/* Composer */}
      {conversation.conversation_status !== "unsubscribed" && (
        <div
          style={{
            background: "#fff",
            border: "1px solid #E2E8F0",
            borderRadius: 10,
            padding: 18,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
              {draftMode === "followup" ? "Write or Generate Follow-up" : "Write or Generate Reply"}
            </h3>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={generating}
                onClick={() => handleGenerateAi("reply")}
              >
                {generating && draftMode === "reply" ? (
                  <>
                    <SpinnerIcon size={13} />
                    Generating…
                  </>
                ) : body && draftMode === "reply" ? (
                  "Regenerate Reply"
                ) : (
                  "Generate AI Reply"
                )}
              </button>
              {canFollowup && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={generating}
                  onClick={() => handleGenerateAi("followup")}
                >
                  {generating && draftMode === "followup" ? (
                    <>
                      <SpinnerIcon size={13} />
                      Generating…
                    </>
                  ) : (
                    "Generate Follow-up"
                  )}
                </button>
              )}
            </div>
          </div>

          {aiNote && (
            <div style={{ fontSize: 12.5, padding: "8px 12px", borderRadius: 6, background: "#EFF6FF", color: "#1E40AF" }}>
              {aiNote}
            </div>
          )}

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="conv-subject">Subject (stays in original Gmail thread)</label>
            <input
              id="conv-subject"
              type="text"
              className="input"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="conv-body">Message</label>
            <textarea
              id="conv-body"
              className="textarea"
              style={{ minHeight: 150 }}
              placeholder="Write your reply here or click Generate AI Reply…"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
              Nothing is sent until you review and click Send.
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={sending || !body.trim()}
              onClick={handleSend}
            >
              {sending ? (
                <>
                  <SpinnerIcon size={13} />
                  Sending…
                </>
              ) : (
                <>
                  <SendIcon size={13} />
                  {draftMode === "followup" ? "Send Follow-up" : "Send Reply"}
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 100,
            padding: 16,
          }}
        >
          <div style={{ background: "#fff", borderRadius: 12, maxWidth: 400, width: "100%", padding: 24 }}>
            <h3 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 600 }}>Delete conversation?</h3>
            <p style={{ margin: "0 0 20px", fontSize: 13.5, color: "#475569" }}>
              Permanently delete this conversation and all its saved messages from MailCompass? This does not delete emails inside Gmail.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={handleDelete}>
                Delete conversation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
