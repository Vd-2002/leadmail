"use client";
import { CloseIcon, SearchIcon, SpinnerIcon } from "./Icons";

const FILTERS = [
  { key: "email", label: "With email" },
  { key: "pending", label: "Pending" },
  { key: "drafted", label: "Drafted" },
  { key: "all", label: "All" },
];

export default function LeadList({
  leads,
  selectedId,
  onSelect,
  emails,
  busy,
  sentIds,
  filter,
  onFilterChange,
  search,
  onSearchChange,
}) {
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
            aria-label="Search leads"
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

        <div className="underline-tabs" role="tablist" aria-label="Filter leads">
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
      </div>

      <div className="queue-scroll">
        {leads.length === 0 ? (
          <div className="queue-empty">No leads match this filter.</div>
        ) : (
          leads.map((l) => {
            const isWorking = Boolean(busy[l.id]);
            const isSent = Boolean(sentIds[l.id]);
            const draft = emails[l.id];
            const isNoFit = Boolean(draft?.no_fit || draft?.matched_offer === "no_fit");
            const needsReview = Boolean(draft?.needs_review || draft?.status === "needs_review");
            const isDrafted = Boolean(draft && !isNoFit);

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
                <div className="lead-item-text">
                  <div className="lead-item-name">
                    {l.name || l.email || "(Unnamed row)"}
                  </div>
                  <div className="lead-item-sub">
                    {l.email || "No email"}
                    {l.address ? ` · ${l.address}` : ""}
                  </div>
                </div>

                <span className={`status-indicator ${statusClass}`}>
                  {isWorking ? <SpinnerIcon size={11} /> : <span className="dot" />}
                  {statusLabel}
                </span>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
