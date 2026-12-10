"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import ComposerPanel from "./components/ComposerPanel";
import {
  CheckIcon,
  CloseIcon,
  LogoMark,
  SpinnerIcon,
  UploadIcon,
} from "./components/Icons";
import LeadList from "./components/LeadList";
import SettingsTab from "./components/SettingsTab";
import UploadHero from "./components/UploadHero";
import { formatFullEmail } from "./components/helpers";

const SETTINGS_KEY = "leadmail_sender_settings_v1";

const PRESETS = [
  { label: "Concise", text: "Keep it concise, under 120 words" },
  { label: "Conversational", text: "Write in a warm, conversational tone" },
  { label: "Free audit", text: "Mention a complimentary 15-minute audit" },
];

export default function Home() {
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
  const [toasts, setToasts] = useState([]);
  const [activeTab, setActiveTab] = useState("workspace");
  const [mobilePane, setMobilePane] = useState("list");
  const [senderSettings, setSenderSettings] = useState({});

  const stopBatchRef = useRef(false);

  function handleSelectLead(id) {
    setSel(id);
    setMobilePane("composer");
    if (typeof window !== "undefined" && window.innerWidth <= 900) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  useEffect(() => {
    let local = {};
    try {
      const saved = localStorage.getItem(SETTINGS_KEY);
      if (saved) {
        local = JSON.parse(saved) || {};
        setSenderSettings(local);
      }
    } catch {
      // Ignore storage errors
    }

    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((server) => {
        if (!server) return;
        const merged = {
          ...server,
          ...Object.fromEntries(
            Object.entries(local).filter(([, v]) => v !== "" && v !== undefined && v !== null)
          ),
          has_password: Boolean(local.smtp_pass || server.has_password),
        };
        setSenderSettings(merged);
      })
      .catch(() => {});
  }, []);

  async function saveSettings(next) {
    setErr("");
    try {
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        const msg = j.detail || "Failed to save settings";
        setErr(msg);
        pushToast(msg, "error");
        return;
      }
      const combined = {
        ...j,
        smtp_pass: next.smtp_pass || senderSettings.smtp_pass || "",
      };
      setSenderSettings(combined);
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(combined));
      } catch {
        // Ignore storage errors
      }
      pushToast("Sender settings saved");
    } catch {
      // Fallback to browser storage if backend unreachable
      setSenderSettings(next);
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {}
      pushToast("Saved in browser (backend unreachable)", "error");
    }
  }

  async function clearSettings() {
    setErr("");
    try {
      localStorage.removeItem(SETTINGS_KEY);
    } catch {}
    try {
      const r = await fetch("/api/settings", { method: "DELETE" });
      const j = await parseResponse(r);
      if (r.ok) {
        const clean = { ...j, smtp_pass: "" };
        setSenderSettings(clean);
        pushToast("Sender settings reset to defaults");
        return clean;
      }
    } catch {}
    setSenderSettings({});
    pushToast("Sender settings reset");
    return {};
  }

  async function testSmtpConnection(payload) {
    try {
      const r = await fetch("/api/test-smtp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        return { ok: false, message: j.detail || "SMTP test failed" };
      }
      return { ok: true, message: `Connected successfully as ${j.email}` };
    } catch {
      return { ok: false, message: "Could not reach backend API" };
    }
  }

  async function parseResponse(r) {
    const raw = await r.text();
    try {
      return raw ? JSON.parse(raw) : {};
    } catch {
      return { detail: raw || `Request failed (${r.status})` };
    }
  }

  function pushToast(message, type = "info") {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 3200);
  }

  async function handleFileUpload(file) {
    if (!file) return;
    setUploading(true);
    setErr("");
    setEmails({});
    setSentIds({});
    setSel(null);
    setSearch("");

    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await parseResponse(r);
      if (!r.ok) {
        setErr(j.detail || "Could not read file.");
        setUploading(false);
        return;
      }

      setLeads(j.leads);
      setStats({ total: j.total, with_email: j.with_email });
      setFileName(file.name);

      const firstWithEmail = j.leads.find((l) => l.email) || j.leads[0];
      if (firstWithEmail) setSel(firstWithEmail.id);

      setFilter(j.with_email > 0 ? "email" : "all");
      pushToast(`Loaded ${j.total} rows (${j.with_email} with email)`);
    } catch {
      setErr("Could not reach the backend API. Check that the server is running.");
    } finally {
      setUploading(false);
    }
  }

  async function generateOne(lead) {
    setBusy((b) => ({ ...b, [lead.id]: true }));
    setErr("");
    try {
      const r = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead,
          extra_instructions: extra,
          sender: senderSettings,
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) throw new Error(j.detail || "Generation failed");
      setEmails((m) => ({ ...m, [lead.id]: j }));
      return true;
    } catch (x) {
      const msg = `${lead.name || lead.email}: ${x.message}`;
      setErr(msg);
      pushToast(msg, "error");
      return false;
    } finally {
      setBusy((b) => ({ ...b, [lead.id]: false }));
    }
  }

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (filter === "email" && !l.email) return false;
      if (filter === "pending" && (!l.email || emails[l.id])) return false;
      if (filter === "drafted" && !emails[l.id]) return false;
      if (!q) return true;
      return (
        (l.name || "").toLowerCase().includes(q) ||
        (l.email || "").toLowerCase().includes(q) ||
        (l.address || "").toLowerCase().includes(q)
      );
    });
  }, [leads, filter, search, emails]);

  const pendingTargets = useMemo(
    () => filteredLeads.filter((l) => l.email && !emails[l.id]),
    [filteredLeads, emails]
  );

  async function generateAllPending() {
    if (pendingTargets.length === 0) return;
    stopBatchRef.current = false;
    setBatchProgress({ done: 0, total: pendingTargets.length });

    let completed = 0;
    for (const item of pendingTargets) {
      if (stopBatchRef.current) break;
      setSel(item.id);
      await generateOne(item);
      completed += 1;
      setBatchProgress({ done: completed, total: pendingTargets.length });
    }

    const wasStopped = stopBatchRef.current;
    setBatchProgress(null);
    pushToast(
      wasStopped
        ? `Stopped after ${completed} draft${completed === 1 ? "" : "s"}.`
        : `Drafted ${completed} email${completed === 1 ? "" : "s"}.`
    );
  }

  function stopBatch() {
    stopBatchRef.current = true;
  }

  function patchEmail(id, key, value) {
    setEmails((m) => ({ ...m, [id]: { ...m[id], [key]: value } }));
  }

  async function sendEmail(lead, mail) {
    setSending((s) => ({ ...s, [lead.id]: true }));
    setErr("");
    try {
      const r = await fetch("/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: lead.email,
          subject: mail.subject,
          body: formatFullEmail(mail),
          sender_name: senderSettings.sender_name || undefined,
          smtp_user: senderSettings.smtp_user || undefined,
          smtp_pass: senderSettings.smtp_pass || undefined,
          smtp_host: senderSettings.smtp_host || undefined,
          smtp_port: senderSettings.smtp_port ? Number(senderSettings.smtp_port) : undefined,
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) throw new Error(j.detail || "Failed to send email");
      setSentIds((s) => ({ ...s, [lead.id]: true }));
      pushToast(`Sent to ${lead.email}`);
    } catch (x) {
      setErr(x.message);
      pushToast(x.message, "error");
    } finally {
      setSending((s) => ({ ...s, [lead.id]: false }));
    }
  }

  function appendPreset(text) {
    setExtra((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return text;
      if (trimmed.toLowerCase().includes(text.toLowerCase())) return prev;
      return `${trimmed}; ${text}`;
    });
  }

  const draftedCount = Object.keys(emails).length;
  const sentCount = Object.keys(sentIds).length;
  const activeLead = leads.find((l) => l.id === sel) || null;
  const activeMail = activeLead ? emails[activeLead.id] : null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark">
              <LogoMark />
            </div>
            <span className="brand-name">LeadMail</span>
            {fileName && (
              <>
                <span className="brand-sep">/</span>
                <span className="brand-file">{fileName}</span>
              </>
            )}
          </div>

          <div className="topbar-right">
            {stats && activeTab === "workspace" && (
              <div className="summary-line tabular">
                <span>
                  <strong>{stats.with_email}</strong> of {stats.total} with email
                </span>
                <span>·</span>
                <span>
                  <strong>{draftedCount}</strong> drafted
                </span>
                {sentCount > 0 && (
                  <>
                    <span>·</span>
                    <span>
                      <strong>{sentCount}</strong> sent
                    </span>
                  </>
                )}
              </div>
            )}

            <nav className="nav-tabs" aria-label="Primary navigation">
              <button
                type="button"
                className={`nav-tab${activeTab === "workspace" ? " active" : ""}`}
                onClick={() => setActiveTab("workspace")}
              >
                Workspace
              </button>
              <button
                type="button"
                className={`nav-tab${activeTab === "settings" ? " active" : ""}`}
                onClick={() => setActiveTab("settings")}
              >
                <span
                  className="dot"
                  style={{
                    background: senderSettings.smtp_user ? "var(--green)" : "#d1d5db",
                  }}
                />
                Settings
              </button>
            </nav>

            {leads.length > 0 && activeTab === "workspace" && (
              <>
                <input
                  id="header-file-input"
                  type="file"
                  className="sr-only-input"
                  accept=".xlsx,.xls,.csv"
                  disabled={uploading || Boolean(batchProgress)}
                  onClick={(e) => {
                    e.currentTarget.value = "";
                  }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f);
                  }}
                />
                <label
                  htmlFor="header-file-input"
                  className="btn btn-secondary btn-sm"
                  style={
                    uploading || Boolean(batchProgress)
                      ? { opacity: 0.45, pointerEvents: "none" }
                      : undefined
                  }
                >
                  <UploadIcon size={14} />
                  {uploading ? "Uploading…" : "Import another"}
                </label>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="main-container">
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

        {activeTab === "settings" ? (
          <SettingsTab
            settings={senderSettings}
            onSave={saveSettings}
            onClear={clearSettings}
            onTestSmtp={testSmtpConnection}
            onBackToWorkspace={() => setActiveTab("workspace")}
          />
        ) : leads.length === 0 ? (
          <UploadHero onFileSelect={handleFileUpload} uploading={uploading} />
        ) : (
          <div className="workspace-frame">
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
                      onClick={() => appendPreset(p.text)}
                    >
                      + {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {batchProgress ? (
                <button type="button" className="btn btn-danger" onClick={stopBatch}>
                  <SpinnerIcon size={14} />
                  Stop ({batchProgress.done}/{batchProgress.total})
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={pendingTargets.length === 0}
                  onClick={generateAllPending}
                >
                  {pendingTargets.length > 0
                    ? `Draft all pending (${pendingTargets.length})`
                    : "All filtered drafted"}
                </button>
              )}
            </div>

            <div className="mobile-pane-bar" role="tablist" aria-label="Workspace view">
              <button
                type="button"
                role="tab"
                aria-selected={mobilePane === "list"}
                className={`mobile-pane-tab${mobilePane === "list" ? " active" : ""}`}
                onClick={() => setMobilePane("list")}
              >
                Leads ({filteredLeads.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobilePane === "composer"}
                className={`mobile-pane-tab${mobilePane === "composer" ? " active" : ""}`}
                onClick={() => setMobilePane("composer")}
              >
                Composer
              </button>
            </div>

            <div className="split-pane" data-mobile-pane={mobilePane}>
              <LeadList
                leads={filteredLeads}
                selectedId={sel}
                onSelect={handleSelectLead}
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
                senderEmail={senderSettings.smtp_user || ""}
                onOpenSettings={() => setActiveTab("settings")}
                onBackToList={() => setMobilePane("list")}
                onGenerate={generateOne}
                onPatch={patchEmail}
                onSend={sendEmail}
                onCopySuccess={() => pushToast("Copied to clipboard")}
              />
            </div>
          </div>
        )}
      </main>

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
