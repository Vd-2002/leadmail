"use client";
import { useEffect, useState } from "react";
import { SpinnerIcon } from "./Icons";

const EVENT_LABELS = {
  email_sent: { label: "Email sent", color: "#2563EB", bg: "#EFF6FF" },
  reply_received: { label: "Reply received", color: "#15803D", bg: "#F0FDF4" },
  followup_sent: { label: "Follow-up sent", color: "#7C3AED", bg: "#F5F3FF" },
  conversation_closed: { label: "Closed", color: "#475569", bg: "#F1F5F9" },
};

function formatDate(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function DashboardOverview({
  onNavigate,
  onOpenConversation,
  onSyncInbox,
  syncing,
  gmailStatus,
  onReconnectGmail,
}) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch("/api/dashboard/stats", { credentials: "include" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || "Could not load dashboard metrics.");
        if (mounted) setStats(data);
      } catch (err) {
        if (mounted) setError(err.message);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div style={{ padding: 32, display: "flex", alignItems: "center", gap: 8, color: "var(--ink-muted)" }}>
        <SpinnerIcon size={16} />
        <span>Loading dashboard overview…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert-bar" role="alert">
        <span>{error}</span>
      </div>
    );
  }

  const cards = [
    { label: "Imported Companies", value: stats?.importedCompanies ?? 0, sub: "Auto-expires in 24h", nav: "leads" },
    { label: "Total Emails Sent", value: stats?.totalEmailsSent ?? 0, sub: "Permanent history", nav: "sent" },
    { label: "Replies Received", value: stats?.repliesReceived ?? 0, sub: "Tracked threads", nav: "inbox" },
    { label: "Unread Replies", value: stats?.unreadReplies ?? 0, sub: "Needs attention", nav: "inbox", accent: "#15803D" },
    { label: "Awaiting Reply", value: stats?.awaitingReply ?? 0, sub: "Open outreach", nav: "sent" },
    { label: "Follow-ups Due", value: stats?.followupsDue ?? 0, sub: "Ready to review", nav: "followups", accent: "#B45309" },
    { label: "Follow-ups Sent", value: stats?.followupsSent ?? 0, sub: "Personalized", nav: "sent" },
    { label: "Closed Conversations", value: stats?.closedConversations ?? 0, sub: "Completed", nav: "sent" },
  ];

  const activity = Array.isArray(stats?.recentActivity) ? stats.recentActivity : [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>Dashboard</h1>
          <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--ink-muted)" }}>
            Sent emails, replies, conversations, and follow-up history stay saved permanently even after imported company data expires.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={syncing}
            onClick={onSyncInbox}
          >
            {syncing ? (
              <>
                <SpinnerIcon size={13} />
                Syncing…
              </>
            ) : (
              "Sync Inbox"
            )}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onNavigate("leads")}
          >
            Go to Company Leads
          </button>
        </div>
      </div>

      {gmailStatus?.needsScopeUpgrade && (
        <div className="warn-bar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span>
            <strong>Additional Gmail permission needed:</strong> Reconnect Gmail to enable automatic reply synchronization for your MailCompass threads.
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={onReconnectGmail}>
            Reconnect Gmail
          </button>
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))",
          gap: 12,
        }}
      >
        {cards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onNavigate(c.nav)}
            style={{
              textAlign: "left",
              background: "#fff",
              border: "1px solid var(--border, #e2e8f0)",
              borderRadius: 10,
              padding: "16px 18px",
              cursor: "pointer",
              transition: "border-color 0.15s",
            }}
          >
            <div style={{ fontSize: 12, color: "var(--ink-muted)", fontWeight: 500 }}>
              {c.label}
            </div>
            <div
              className="tabular"
              style={{
                fontSize: 28,
                fontWeight: 700,
                margin: "6px 0 2px",
                color: c.accent || "var(--ink, #0f172a)",
              }}
            >
              {c.value}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>{c.sub}</div>
          </button>
        ))}
      </div>

      <section
        style={{
          background: "#fff",
          border: "1px solid var(--border, #e2e8f0)",
          borderRadius: 10,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid var(--border, #e2e8f0)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Recent Activity</h2>
          <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            Last {activity.length} events
          </span>
        </div>

        {activity.length === 0 ? (
          <div style={{ padding: 28, textAlign: "center", fontSize: 13.5, color: "var(--ink-muted)" }}>
            No email activity yet. Import companies and send your first outreach email from Company Leads.
          </div>
        ) : (
          <div>
            {activity.map((ev) => {
              const badge = EVENT_LABELS[ev.event] || EVENT_LABELS.email_sent;
              return (
                <div
                  key={ev.id}
                  onClick={() => onOpenConversation(ev.conversation_id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") onOpenConversation(ev.conversation_id);
                  }}
                  style={{
                    padding: "12px 18px",
                    borderBottom: "1px solid #f1f5f9",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: badge.bg,
                        color: badge.color,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {badge.label}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {ev.company_name || ev.email} — {ev.subject || "(No subject)"}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>{ev.email}</div>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--ink-muted)", whiteSpace: "nowrap" }}>
                    {formatDate(ev.created_at)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
