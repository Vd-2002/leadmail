"use client";
import { useCallback, useEffect, useState } from "react";
import { SpinnerIcon } from "./Icons";

const STATUS_BADGE = {
  awaiting_reply: { label: "Awaiting Reply", bg: "#EFF6FF", color: "#1D4ED8" },
  replied: { label: "Replied", bg: "#F0FDF4", color: "#15803D" },
  followup_due: { label: "Follow-up Due", bg: "#FFFBEB", color: "#B45309" },
  followup_sent: { label: "Follow-up Sent", bg: "#F5F3FF", color: "#6D28D9" },
  closed: { label: "Closed", bg: "#F1F5F9", color: "#475569" },
  unsubscribed: { label: "Unsubscribed", bg: "#FEF2F2", color: "#B91C1C" },
};

function fmtDate(iso) {
  if (!iso) return "—";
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

export default function SentInboxView({
  mode = "sent", // "sent" | "inbox"
  csrfToken,
  gmailStatus,
  syncing,
  onSyncInbox,
  onReconnectGmail,
  onOpenConversation,
  onBulkFollowup,
  onUnreadChange,
}) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [sortDir, setSortDir] = useState("desc");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const authHeaders = (extra = {}) => ({
    ...extra,
    ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
  });

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        view: mode,
        status,
        search: debouncedSearch,
        unread: unreadOnly ? "1" : "0",
        sortBy: mode === "inbox" ? "last_received_at" : "last_sent_at",
        sortDir,
        page: String(page),
        limit: "25",
      });
      const res = await fetch(`/api/conversations?${qs.toString()}`, {
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setRows(data.conversations || []);
        setTotal(data.total || 0);
        setTotalPages(data.totalPages || 1);
        setLastSyncedAt(data.lastSyncedAt || null);
        if (typeof data.unreadCount === "number") onUnreadChange?.(data.unreadCount);
      }
    } finally {
      setLoading(false);
    }
  }, [mode, status, debouncedSearch, unreadOnly, sortDir, page, onUnreadChange]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  async function toggleRead(row, nextRead) {
    const res = await fetch(`/api/conversations/${encodeURIComponent(row.id)}`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      credentials: "include",
      body: JSON.stringify({ isRead: nextRead }),
    });
    if (res.ok) loadList();
  }

  const eligibleRows = rows.filter(
    (r) =>
      !r.last_received_at &&
      r.conversation_status !== "closed" &&
      r.conversation_status !== "unsubscribed" &&
      r.conversation_status !== "replied"
  );

  function toggleOne(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAll() {
    const ids = eligibleRows.map((r) => r.id);
    const allSelected = ids.length > 0 && ids.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : ids);
  }

  const isInbox = mode === "inbox";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>
            {isInbox ? "Inbox" : "Sent Emails"}
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ink-muted)" }}>
            {isInbox
              ? "Replies to emails sent through MailCompass (private unrelated Gmail messages are never imported)."
              : "Permanent record of every email sent through MailCompass — preserved even after imported company data expires."}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {lastSyncedAt && (
            <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
              Last synced: {fmtDate(lastSyncedAt)}
            </span>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={syncing}
            onClick={async () => {
              await onSyncInbox?.();
              loadList();
            }}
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
          {!isInbox && selectedIds.length > 0 && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onBulkFollowup?.(rows.filter((r) => selectedIds.includes(r.id)))}
            >
              Bulk Follow-up ({selectedIds.length})
            </button>
          )}
        </div>
      </div>

      {isInbox && gmailStatus?.needsScopeUpgrade && (
        <div className="warn-bar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span>
            To synchronize replies from Gmail, please grant read-only permission for MailCompass threads.
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={onReconnectGmail}>
            Reconnect Gmail
          </button>
        </div>
      )}

      {/* Filters */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input
          type="text"
          className="input"
          style={{ maxWidth: 280 }}
          placeholder="Search recipient, company, subject…"
          value={search}
          onChange={(e) => {
            setPage(1);
            setSearch(e.target.value);
          }}
        />
        {isInbox ? (
          <select
            className="input"
            style={{ width: "auto" }}
            value={unreadOnly ? "unread" : "all"}
            onChange={(e) => {
              setPage(1);
              setUnreadOnly(e.target.value === "unread");
            }}
          >
            <option value="all">All replies</option>
            <option value="unread">Unread only</option>
          </select>
        ) : (
          <select
            className="input"
            style={{ width: "auto" }}
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
          >
            <option value="all">All Sent</option>
            <option value="awaiting_reply">Awaiting Reply</option>
            <option value="replied">Replied</option>
            <option value="followup_sent">Follow-up Sent</option>
            <option value="followup_due">Follow-up Due</option>
            <option value="closed">Closed</option>
            <option value="unsubscribed">Unsubscribed</option>
          </select>
        )}
        <select
          className="input"
          style={{ width: "auto" }}
          value={sortDir}
          onChange={(e) => setSortDir(e.target.value)}
        >
          <option value="desc">Newest first</option>
          <option value="asc">Oldest first</option>
        </select>
        <span style={{ fontSize: 12.5, color: "var(--ink-muted)", marginLeft: "auto" }}>
          {total} {total === 1 ? "conversation" : "conversations"}
        </span>
      </div>

      {/* Table */}
      <div
        style={{
          background: "#fff",
          border: "1px solid var(--border, #e2e8f0)",
          borderRadius: 10,
          overflowX: "auto",
        }}
      >
        {loading ? (
          <div style={{ padding: 32, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, color: "var(--ink-muted)" }}>
            <SpinnerIcon size={15} />
            <span>Loading…</span>
          </div>
        ) : rows.length === 0 ? (
          <div style={{ padding: 36, textAlign: "center", fontSize: 13.5, color: "var(--ink-muted)" }}>
            {isInbox
              ? "No replies found yet. Click Sync Inbox after a prospect replies."
              : "No sent emails yet. Send an email from Company Leads to start building your permanent history."}
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left" }}>
                {!isInbox && (
                  <th style={{ padding: "10px 12px", width: 36 }}>
                    <input
                      type="checkbox"
                      checked={eligibleRows.length > 0 && eligibleRows.every((r) => selectedIds.includes(r.id))}
                      onChange={toggleAll}
                      aria-label="Select all eligible emails"
                    />
                  </th>
                )}
                <th style={{ padding: "10px 12px" }}>{isInbox ? "From" : "Recipient"}</th>
                <th style={{ padding: "10px 12px" }}>Company</th>
                <th style={{ padding: "10px 12px" }}>{isInbox ? "Subject & Preview" : "Subject"}</th>
                <th style={{ padding: "10px 12px" }}>Status</th>
                {!isInbox && <th style={{ padding: "10px 12px" }}>Follow-ups</th>}
                <th style={{ padding: "10px 12px" }}>{isInbox ? "Received" : "Sent"}</th>
                {isInbox && <th style={{ padding: "10px 12px" }}>Read</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const badge = STATUS_BADGE[r.conversation_status] || STATUS_BADGE.awaiting_reply;
                const isUnread = r.unread_count > 0;
                const eligible =
                  !r.last_received_at &&
                  r.conversation_status !== "closed" &&
                  r.conversation_status !== "unsubscribed" &&
                  r.conversation_status !== "replied";

                return (
                  <tr
                    key={r.id}
                    onClick={() => onOpenConversation(r.id)}
                    style={{
                      borderBottom: "1px solid #F1F5F9",
                      cursor: "pointer",
                      background: isInbox && isUnread ? "#F0FDF4" : "#fff",
                      fontWeight: isInbox && isUnread ? 600 : 400,
                    }}
                  >
                    {!isInbox && (
                      <td style={{ padding: "10px 12px" }} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          disabled={!eligible}
                          checked={selectedIds.includes(r.id)}
                          onChange={() => toggleOne(r.id)}
                          aria-label={`Select ${r.recipient_email}`}
                        />
                      </td>
                    )}
                    <td style={{ padding: "10px 12px" }}>
                      <div>{r.recipient_name || r.recipient_email}</div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-muted)", fontWeight: 400 }}>
                        {r.recipient_email}
                      </div>
                    </td>
                    <td style={{ padding: "10px 12px" }}>{r.company_name || "—"}</td>
                    <td style={{ padding: "10px 12px", maxWidth: 320 }}>
                      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {r.subject || "(No subject)"}
                      </div>
                      {isInbox && r.last_reply_preview && (
                        <div style={{ fontSize: 11.5, color: "var(--ink-muted)", fontWeight: 400, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {r.last_reply_preview}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "10px 12px" }}>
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
                    </td>
                    {!isInbox && (
                      <td style={{ padding: "10px 12px", textAlign: "center" }}>
                        {r.followup_count || 0}
                      </td>
                    )}
                    <td style={{ padding: "10px 12px", whiteSpace: "nowrap", color: "var(--ink-muted)", fontWeight: 400 }}>
                      {fmtDate(isInbox ? r.last_received_at : r.last_sent_at)}
                    </td>
                    {isInbox && (
                      <td style={{ padding: "10px 12px" }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="link-btn"
                          style={{ fontSize: 12 }}
                          onClick={() => toggleRead(r, isUnread)}
                        >
                          {isUnread ? "Mark read" : "Mark unread"}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
