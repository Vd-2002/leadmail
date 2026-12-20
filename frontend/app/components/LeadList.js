"use client";
import { CloseIcon, SearchIcon, SpinnerIcon } from "./Icons";
import { formatTimeRemaining } from "./helpers";

const FILTERS = [
  { key: "email", label: "With email" },
  { key: "pending", label: "Pending" },
  { key: "drafted", label: "Drafted" },
  { key: "sent", label: "Sent" },
  { key: "all", label: "All" },
];

export default function LeadList({
  leads,
  selectedId,
  onSelect,
  checkedIds = [],
  onToggleCheck,
  onToggleSelectAll,
  onDeleteOne,
  onDeleteSelected,
  emails,
  busy,
  sentIds,
  filter,
  onFilterChange,
  search,
  onSearchChange,
}) {
  const checkedSet = new Set(checkedIds);
  const allVisibleSelected =
    leads.length > 0 && leads.every((l) => checkedSet.has(l.id));

  return (
    <aside className="queue-pane">
      <div className="queue-controls">
        <div className="search-wrap">
          <span className="search-icon">
            <SearchIcon size={14} />
          </span>
          <input
            type="text"
            className="input"
            placeholder="Filter by name, email, city…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Search companies"
          />
          {search && (
            <button
              type="button"
              className="clear-btn"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
            >
              <CloseIcon size={13} />
            </button>
          )}
        </div>

        <div className="underline-tabs" role="tablist" aria-label="Filter companies">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              className={`u-tab${filter === f.key ? " active" : ""}`}
              onClick={() => onFilterChange(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {leads.length > 0 && (onToggleSelectAll || checkedIds.length > 0) && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              paddingTop: 6,
              fontSize: 12,
              color: "var(--ink-muted)",
            }}
          >
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                cursor: "pointer",
                userSelect: "none",
              }}
            >
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={() => onToggleSelectAll?.(leads.map((l) => l.id))}
                aria-label="Select all visible companies"
              />
              <span>
                {checkedIds.length > 0
                  ? `${checkedIds.length} selected`
                  : "Select all"}
              </span>
            </label>
            {checkedIds.length > 0 && onDeleteSelected && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                style={{ padding: "2px 8px", fontSize: 11 }}
                onClick={onDeleteSelected}
              >
                Delete selected ({checkedIds.length})
              </button>
            )}
          </div>
        )}
      </div>

      <div className="queue-scroll">
        {leads.length === 0 ? (
          <div className="queue-empty">No companies match this filter.</div>
        ) : (
          leads.map((l) => {
            const isWorking = Boolean(busy[l.id]);
            const isSent = Boolean(sentIds[l.id]);
            const draft = emails[l.id];
            const isNoFit = Boolean(draft?.no_fit || draft?.matched_offer === "no_fit");
            const needsReview = Boolean(
              draft?.needs_review || draft?.status === "needs_review"
            );
            const isDrafted = Boolean(draft && !isNoFit);
            const isChecked = checkedSet.has(l.id);
            const expiryText = formatTimeRemaining(l.expires_at);

            let statusClass = "status-pending";
            let statusLabel = "Pending";
            if (!l.email) {
              statusClass = "status-none";
              statusLabel = "No email";
            } else if (isWorking) {
              statusClass = "status-working";
              statusLabel = "Working";
            } else if (isSent) {
              statusClass = "status-sent";
              statusLabel = "Sent";
            } else if (isNoFit) {
              statusClass = "status-none";
              statusLabel = "No fit";
            } else if (needsReview) {
              statusClass = "status-working";
              statusLabel = "Needs review";
            } else if (isDrafted) {
              statusClass = "status-drafted";
              statusLabel = "Drafted";
            }

            return (
              <div
                key={l.id}
                role="button"
                tabIndex={0}
                className={`lead-item${selectedId === l.id ? " selected" : ""}`}
                onClick={() => onSelect(l.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(l.id);
                  }
                }}
              >
                {onToggleCheck && (
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => onToggleCheck(l.id)}
                    aria-label={`Select ${l.name || l.email}`}
                    style={{ marginTop: 3, flexShrink: 0 }}
                  />
                )}

                <div className="lead-item-text" style={{ minWidth: 0 }}>
                  <div className="lead-item-name">
                    {l.name || l.email || "(Unnamed row)"}
                  </div>
                  <div className="lead-item-sub">
                    {l.email || "No email"}
                    {l.address ? ` · ${l.address}` : ""}
                  </div>
                  {expiryText && (
                    <div
                      style={{
                        fontSize: 10.5,
                        color: "var(--ink-muted)",
                        marginTop: 2,
                      }}
                    >
                      {expiryText}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-end",
                    gap: 4,
                    flexShrink: 0,
                  }}
                >
                  <span className={`status-indicator ${statusClass}`}>
                    {isWorking ? <SpinnerIcon size={11} /> : <span className="dot" />}
                    {statusLabel}
                  </span>
                  {onDeleteOne && (
                    <button
                      type="button"
                      className="link-btn"
                      style={{
                        fontSize: 11,
                        color: "var(--ink-muted)",
                        padding: 0,
                      }}
                      title="Delete company"
                      aria-label={`Delete ${l.name || l.email}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteOne(l);
                      }}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
