"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ComposerPanel from "../components/ComposerPanel";
import { CheckIcon, CloseIcon, SpinnerIcon, UploadIcon } from "../components/Icons";
import LeadList from "../components/LeadList";
import UploadHero from "../components/UploadHero";
import { formatFullEmail } from "../components/helpers";
import { useDashboard } from "./DashboardContext";

const PRESETS = [
  { label: "Concise", text: "Keep it concise, under 120 words" },
  { label: "Conversational", text: "Write in a warm, conversational tone" },
  { label: "Free audit", text: "Mention a complimentary 15-minute audit" },
];

export default function DashboardPage() {
  const router = useRouter();
  const { user, csrfToken, gmailStatus, usage, senderSettings, refreshAccountState } =
    useDashboard();

  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState(null);
  const [fileName, setFileName] = useState("");
  const [sel, setSel] = useState(null);
  const [emails, setEmails] = useState({});
  const [busy, setBusy] = useState({});
  const [sending, setSending] = useState({});
  const [sentIds, setSentIds] = useState({});
  const [err, setErr] = useState("");
  const [extra, setExtra] = useState("");
  const [filter, setFilter] = useState("email");
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [batchProgress, setBatchProgress] = useState(null);
  const [mobilePane, setMobilePane] = useState("list");
  const [toasts, setToasts] = useState([]);

  const stopBatchRef = useRef(false);
  const workspaceLoadedRef = useRef(false);

  const pushToast = useCallback((message, type = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 3400);
  }, []);

  const persistWorkspace = useCallback(
    async (nextState) => {
      if (!csrfToken) return;
      try {
        await fetch("/api/workspace", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          },
          credentials: "include",
          body: JSON.stringify(nextState),
        });
      } catch {
        // Best-effort persistence
      }
    },
    [csrfToken]
  );

  // Restore saved imported sheet & drafts from MySQL on mount
  useEffect(() => {
    if (workspaceLoadedRef.current) return;
    workspaceLoadedRef.current = true;
    fetch("/api/workspace", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((ws) => {
        if (!ws || !Array.isArray(ws.leads) || ws.leads.length === 0) return;
        setLeads(ws.leads);
        setStats(ws.stats || null);
        setFileName(ws.fileName || "");
        setEmails(ws.emails || {});
        setSentIds(ws.sentIds || {});
        const first = ws.leads.find((l) => l.email) || ws.leads[0];
        setSel(first ? first.id : null);
      })
      .catch(() => {});
  }, []);

  async function parseResponse(r) {
    const raw = await r.text();
    try {
      return raw ? JSON.parse(raw) : {};
    } catch {
      return { detail: raw || `Request failed (${r.status})` };
    }
  }

  function authHeaders(extraHeaders = {}) {
    return {
      ...extraHeaders,
      ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
    };
  }

  async function handleFileUpload(file) {
    setUploading(true);
    setErr("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await parseResponse(r);
      if (!r.ok) throw new Error(j.detail || "Upload failed");
      setLeads(j.leads || []);
      setStats(j.stats || null);
      setFileName(file.name);
      setEmails({});
      setSentIds({});
      const first = (j.leads || []).find((l) => l.email) || j.leads?.[0];
      setSel(first ? first.id : null);
      await persistWorkspace({
        fileName: file.name,
        leads: j.leads || [],
        stats: j.stats || null,
        emails: {},
        sentIds: {},
      });
      pushToast(`Imported ${(j.leads || []).length} leads from ${file.name}`);
    } catch (x) {
      setErr(x.message);
      pushToast(x.message, "error");
    } finally {
      setUploading(false);
    }
  }

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (filter === "email" && !l.email) return false;
      if (filter === "drafted" && !emails[l.id]) return false;
      if (filter === "sent" && !sentIds[l.id]) return false;
      if (!q) return true;
      return (
        (l.name || "").toLowerCase().includes(q) ||
        (l.email || "").toLowerCase().includes(q) ||
        (l.address || "").toLowerCase().includes(q)
      );
    });
  }, [leads, filter, search, emails, sentIds]);

  async function generateOne(lead) {
    if (!lead) return;
    setBusy((b) => ({ ...b, [lead.id]: true }));
    setErr("");
    try {
      const r = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead,
          extra_instructions: extra,
          sender_profile: senderSettings,
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) throw new Error(j.detail || "Generation failed");
      setEmails((e) => {
        const nextEmails = { ...e, [lead.id]: j };
        persistWorkspace({ fileName, leads, stats, emails: nextEmails, sentIds });
        return nextEmails;
      });
      pushToast(`Draft ready for ${lead.name || lead.email}`);
    } catch (x) {
      setErr(x.message);
      pushToast(x.message, "error");
    } finally {
      setBusy((b) => ({ ...b, [lead.id]: false }));
    }
  }

  async function generateAll() {
    const targets = filteredLeads.filter((l) => l.email && !emails[l.id]);
    if (!targets.length) return;
    stopBatchRef.current = false;
    setBatchProgress({ done: 0, total: targets.length });
    for (let i = 0; i < targets.length; i++) {
      if (stopBatchRef.current) break;
      await generateOne(targets[i]);
      setBatchProgress({ done: i + 1, total: targets.length });
    }
    setBatchProgress(null);
  }

  function patchEmail(id, patch) {
    setEmails((prev) => {
      const nextEmails = {
        ...prev,
        [id]: { ...(prev[id] || {}), ...patch },
      };
      persistWorkspace({ fileName, leads, stats, emails: nextEmails, sentIds });
      return nextEmails;
    });
  }

  async function sendEmail(lead) {
    const mail = emails[lead.id];
    if (!mail || !lead.email) return;
    if (!gmailStatus?.connected) {
      pushToast("Connect Gmail in the Gmail Connection tab before sending.", "error");
      router.push("/dashboard/gmail");
      return;
    }
    setSending((s) => ({ ...s, [lead.id]: true }));
    setErr("");
    try {
      const r = await fetch("/api/email/send", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({
          to: lead.email,
          subject: mail.subject,
          body: formatFullEmail(mail),
          recipientId: String(lead.id),
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) await refreshAccountState();
        throw new Error(j.detail || "Send failed");
      }
      setSentIds((s) => {
        const nextSent = { ...s, [lead.id]: true };
        persistWorkspace({ fileName, leads, stats, emails, sentIds: nextSent });
        return nextSent;
      });
      pushToast(`Sent email to ${lead.email}`);
      await refreshAccountState();
    } catch (x) {
      setErr(x.message);
      pushToast(x.message, "error");
    } finally {
      setSending((s) => ({ ...s, [lead.id]: false }));
    }
  }

  const activeLead = leads.find((l) => l.id === sel) || null;
  const activeMail = activeLead ? emails[activeLead.id] : null;
  const unDraftedCount = filteredLeads.filter((l) => l.email && !emails[l.id]).length;

  return (
    <div className="w-full flex flex-col gap-4">
      {err && (
        <div className="alert-bar" role="alert">
          <span>{err}</span>
          <button
            type="button"
            className="clear-btn"
            onClick={() => setErr("")}
            aria-label="Dismiss error"
          >
            <CloseIcon size={14} />
          </button>
        </div>
      )}

      {leads.length === 0 ? (
        <UploadHero
          onFileSelect={handleFileUpload}
          uploading={uploading}
          user={user}
          gmailStatus={gmailStatus}
          usage={usage}
          profileComplete={Boolean(senderSettings?.offer_description)}
          onOpenSettings={() => router.push("/dashboard/settings")}
        />
      ) : (
        <div className="workspace-frame w-full">
          <div className="toolbar">
            <div className="toolbar-left">
              <span className="toolbar-label">Instructions</span>
              <input
                type="text"
                className="input toolbar-input"
                placeholder="Optional tone or offer instructions for drafts…"
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
              />
              <div className="preset-group">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="preset-btn"
                    onClick={() =>
                      setExtra((prev) => (prev.trim() ? `${prev.trim()}; ${p.text}` : p.text))
                    }
                  >
                    + {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="toolbar-actions flex items-center gap-2">
              <input
                id="dashboard-reupload"
                type="file"
                className="sr-only-input"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f);
                }}
              />
              <label htmlFor="dashboard-reupload" className="btn btn-secondary btn-sm">
                <UploadIcon size={14} />
                {fileName ? `Change (${fileName})` : "Import another"}
              </label>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  await fetch("/api/workspace", {
                    method: "DELETE",
                    headers: authHeaders(),
                    credentials: "include",
                  }).catch(() => {});
                  setLeads([]);
                  setStats(null);
                  setFileName("");
                  setEmails({});
                  setSentIds({});
                  setSel(null);
                }}
              >
                Clear sheet
              </button>

              {batchProgress ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    stopBatchRef.current = true;
                  }}
                >
                  <SpinnerIcon size={13} />
                  Stop ({batchProgress.done}/{batchProgress.total})
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={unDraftedCount === 0}
                  onClick={generateAll}
                >
                  Draft {unDraftedCount} remaining
                </button>
              )}
            </div>
          </div>

          <div className="split-pane" data-mobile-pane={mobilePane}>
            <LeadList
              leads={filteredLeads}
              selectedId={sel}
              onSelect={(id) => {
                setSel(id);
                setMobilePane("composer");
              }}
              emails={emails}
              busy={busy}
              sentIds={sentIds}
              filter={filter}
              onFilterChange={setFilter}
              search={search}
              onSearchChange={setSearch}
            />

            <ComposerPanel
              lead={activeLead}
              mail={activeMail}
              isBusy={activeLead ? Boolean(busy[activeLead.id]) : false}
              isSent={activeLead ? Boolean(sentIds[activeLead.id]) : false}
              isSending={activeLead ? Boolean(sending[activeLead.id]) : false}
              gmailStatus={gmailStatus}
              onOpenSettings={() => router.push("/dashboard/gmail")}
              onBackToList={() => setMobilePane("list")}
              onGenerate={generateOne}
              onPatch={patchEmail}
              onSend={sendEmail}
              onCopySuccess={() => pushToast("Copied to clipboard")}
            />
          </div>
        </div>
      )}

      {toasts.length > 0 && (
        <div className="toast-wrap" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast${t.type === "error" ? " error" : ""}`}>
              {t.type !== "error" && <CheckIcon size={14} />}
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
