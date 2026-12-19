"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ComposerPanel from "./components/ComposerPanel";
import {
  CheckIcon,
  CloseIcon,
  SpinnerIcon,
  UploadIcon,
} from "./components/Icons";
import LandingPage from "./components/LandingPage";
import LeadList from "./components/LeadList";
import SettingsTab from "./components/SettingsTab";
import UploadHero from "./components/UploadHero";
import { formatFullEmail } from "./components/helpers";
import { CACHE_VERSION } from "../lib/profile";

const PRESETS = [
  { label: "Concise", text: "Keep it concise, under 120 words" },
  { label: "Conversational", text: "Write in a warm, conversational tone" },
  { label: "Free audit", text: "Mention a complimentary 15-minute audit" },
];

const OAUTH_ERROR_MESSAGES = {
  cancelled: "Google authorization was cancelled. Connect Gmail whenever you're ready.",
  invalid_state: "Your OAuth session expired or failed CSRF validation. Please try connecting again.",
  token_exchange_failed: "Google could not complete the authorization exchange. Please try again.",
  insufficient_scope:
    "Gmail send permission was not granted. Please check the gmail.send permission on Google's consent screen.",
  invalid_id_token: "Could not verify your Google account identity token. Please try again.",
  unverified_email: "Your Google account email must be verified to connect Gmail.",
  no_refresh_token:
    "Google did not return a refresh token. Please reconnect and approve offline access.",
  server_error: "An unexpected server error occurred while connecting Gmail. Please try again.",
};

export default function Home() {
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [gmailStatus, setGmailStatus] = useState({
    connected: false,
    status: "disconnected",
    email: "",
    needsReconnect: false,
    lastError: "",
  });
  const [usage, setUsage] = useState(null);
  const [suppressed, setSuppressed] = useState([]);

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
  const [oauthNotice, setOauthNotice] = useState(null);
  const [versionInfo, setVersionInfo] = useState({
    frontendSha: "…",
    backendSha: "…",
    cacheVersion: CACHE_VERSION,
  });

  const stopBatchRef = useRef(false);
  const workspaceLoadedRef = useRef(false);

  async function parseResponse(r) {
    const raw = await r.text();
    try {
      return raw ? JSON.parse(raw) : {};
    } catch {
      return { detail: raw || `Request failed (${r.status})` };
    }
  }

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

  const refreshAccountState = useCallback(async () => {
    try {
      const sesRes = await fetch("/api/auth/session", { credentials: "include" });
      if (!sesRes.ok) return;
      const ses = await sesRes.json();

      setAuthenticated(Boolean(ses.authenticated));
      setUser(ses.user || null);
      setCsrfToken(ses.csrfToken || "");
      if (ses.gmail) setGmailStatus(ses.gmail);

      if (ses.authenticated) {
        const [connRes, setRes, statusRes] = await Promise.all([
          fetch("/api/email/connection", { credentials: "include" }),
          fetch("/api/settings", { credentials: "include" }),
          fetch("/api/email/status", { credentials: "include" }),
        ]);

        if (connRes.ok) {
          const conn = await connRes.json();
          setGmailStatus({
            connected: Boolean(conn.connected),
            status: conn.status || "disconnected",
            email: conn.email || "",
            needsReconnect: Boolean(conn.needsReconnect),
            lastError: conn.lastError || "",
          });
          if (conn.usage) setUsage(conn.usage);
        }
        if (setRes.ok) {
          setSenderSettings(await setRes.json());
        }
        if (statusRes.ok) {
          const st = await statusRes.json();
          if (st.usage) setUsage(st.usage);
          if (Array.isArray(st.suppressed)) setSuppressed(st.suppressed);
        }

        if (!workspaceLoadedRef.current) {
          workspaceLoadedRef.current = true;
          const wsRes = await fetch("/api/workspace", { credentials: "include" });
          if (wsRes.ok) {
            const ws = await wsRes.json();
            if (ws && Array.isArray(ws.leads) && ws.leads.length > 0) {
              setLeads(ws.leads);
              setStats(ws.stats || null);
              setFileName(ws.fileName || "");
              setEmails(ws.emails || {});
              setSentIds(ws.sentIds || {});
              const first = ws.leads.find((l) => l.email) || ws.leads[0];
              setSel(first ? first.id : null);
            }
          }
        }
      } else {
        setUsage(null);
        setSuppressed([]);
        setSenderSettings({});
      }
    } catch {
      // Handled gracefully
    } finally {
      setSessionLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      const gmail = params.get("gmail");
      const gmailError = params.get("gmail_error");

      if (tab === "settings" || gmailError) {
        setActiveTab("settings");
      } else if (tab === "workspace") {
        setActiveTab("workspace");
      }

      if (gmail === "connected") {
        setOauthNotice({
          type: "success",
          message: "Gmail account connected successfully. You can now send emails directly.",
        });
      } else if (gmailError) {
        setOauthNotice({
          type: "error",
          message:
            OAUTH_ERROR_MESSAGES[gmailError] ||
            "Could not connect your Gmail account. Please try again.",
        });
      }
      if (tab || gmail || gmailError) {
        window.history.replaceState({}, "", "/");
      }
    }

    refreshAccountState();

    Promise.allSettled([
      fetch("/api/version").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/backend-version").then((r) => (r.ok ? r.json() : null)),
    ]).then(([fe, be]) => {
      setVersionInfo({
        frontendSha: fe.status === "fulfilled" && fe.value?.git_sha ? fe.value.git_sha : "unknown",
        backendSha: be.status === "fulfilled" && be.value?.git_sha ? be.value.git_sha : "unreachable",
        cacheVersion: CACHE_VERSION,
      });
    });
  }, [refreshAccountState]);

  function authHeaders(extraHeaders = {}) {
    return {
      ...extraHeaders,
      ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
    };
  }

  async function signInWithGoogle() {
    window.location.assign("/api/auth/google?intent=login&tab=workspace");
  }

  async function connectGmail() {
    setErr("");
    try {
      const r = await fetch(`/api/auth/google?mode=json&intent=gmail&tab=settings`, {
        credentials: "include",
      });
      const j = await parseResponse(r);
      if (!r.ok || !j.authorizationUrl) {
        const msg = j.detail || "Could not start Google OAuth authorization.";
        setOauthNotice({ type: "error", message: msg });
        pushToast(msg, "error");
        return;
      }
      window.location.assign(j.authorizationUrl);
    } catch {
      const msg = "Could not start Google OAuth flow. Please try again.";
      setOauthNotice({ type: "error", message: msg });
      pushToast(msg, "error");
    }
  }

  async function disconnectGmail() {
    const r = await fetch("/api/auth/disconnect", {
      method: "POST",
      headers: authHeaders(),
      credentials: "include",
    });
    if (r.ok) {
      await refreshAccountState();
      pushToast("Gmail disconnected");
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: authHeaders(),
      credentials: "include",
    }).catch(() => {});
    setAuthenticated(false);
    setUser(null);
    setCsrfToken("");
    setLeads([]);
    setEmails({});
    setSentIds({});
    pushToast("Signed out");
  }

  async function handleDeleteAccount() {
    const r = await fetch("/api/auth/account", {
      method: "DELETE",
      headers: authHeaders(),
      credentials: "include",
    });
    if (r.ok) {
      setAuthenticated(false);
      setUser(null);
      setCsrfToken("");
      setSenderSettings({});
      setLeads([]);
      setEmails({});
      setSentIds({});
      pushToast("Your MailCompass account has been deleted.");
    }
  }

  async function saveSettings(profilePayload) {
    const r = await fetch("/api/settings", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      credentials: "include",
      body: JSON.stringify(profilePayload),
    });
    const j = await parseResponse(r);
    if (!r.ok) {
      return { ok: false, message: j.detail || "Could not save profile." };
    }
    setSenderSettings(j);
    return { ok: true, saved: j };
  }

  async function cleanupLegacySettings() {
    const r = await fetch("/api/settings?mode=legacy", {
      method: "DELETE",
      headers: authHeaders(),
      credentials: "include",
    });
    const j = await parseResponse(r);
    if (r.ok) setSenderSettings(j);
    return r.ok;
  }

  async function resetAllSettings() {
    const r = await fetch("/api/settings?mode=all", {
      method: "DELETE",
      headers: authHeaders(),
      credentials: "include",
    });
    const j = await parseResponse(r);
    if (r.ok) setSenderSettings(j);
    return r.ok;
  }

  async function addSuppression(email) {
    const r = await fetch("/api/unsubscribe", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      credentials: "include",
      body: JSON.stringify({ email }),
    });
    if (r.ok) await refreshAccountState();
    return r.ok;
  }

  async function removeSuppression(email) {
    const r = await fetch(`/api/unsubscribe?email=${encodeURIComponent(email)}`, {
      method: "DELETE",
      headers: authHeaders(),
      credentials: "include",
    });
    if (r.ok) await refreshAccountState();
    return r.ok;
  }

  async function mergeSuppressions(list) {
    for (const email of list) {
      await addSuppression(email);
    }
    await refreshAccountState();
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
      pushToast("Connect Gmail in Settings before sending.", "error");
      setActiveTab("settings");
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

  if (!sessionLoaded) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center text-light-on-surface font-body">
        <div className="flex items-center gap-2.5 text-sm font-medium text-light-on-surface-variant">
          <SpinnerIcon size={18} />
          <span>Loading MailCompass…</span>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <>
        <LandingPage onSignIn={signInWithGoogle} />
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
      </>
    );
  }

  const draftedCount = Object.keys(emails).length;
  const sentCount = Object.keys(sentIds).length;
  const activeLead = leads.find((l) => l.id === sel) || null;
  const activeMail = activeLead ? emails[activeLead.id] : null;
  const unDraftedCount = filteredLeads.filter((l) => l.email && !emails[l.id]).length;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <img
              src="/media/mailcompass-logo.png"
              alt="MailCompass"
              style={{ height: 28, width: "auto", objectFit: "contain" }}
            />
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
                    background: gmailStatus?.connected
                      ? "var(--green)"
                      : gmailStatus?.needsReconnect
                      ? "var(--amber)"
                      : "#d1d5db",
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
            authenticated={authenticated}
            user={user}
            settings={senderSettings}
            gmailStatus={gmailStatus}
            usage={usage}
            suppressed={suppressed}
            oauthNotice={oauthNotice}
            onClearOauthNotice={() => setOauthNotice(null)}
            onConnectGmail={connectGmail}
            onDisconnectGmail={disconnectGmail}
            onVerifyGmail={refreshAccountState}
            onLogout={handleLogout}
            onDeleteAccount={handleDeleteAccount}
            onSave={saveSettings}
            onCleanupLegacy={cleanupLegacySettings}
            onResetAll={resetAllSettings}
            onMergeSuppressions={mergeSuppressions}
            onAddSuppression={addSuppression}
            onRemoveSuppression={removeSuppression}
            onBackToWorkspace={() => setActiveTab("workspace")}
            versionInfo={versionInfo}
            csrfToken={csrfToken}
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
                      onClick={() =>
                        setExtra((prev) => (prev.trim() ? `${prev.trim()}; ${p.text}` : p.text))
                      }
                    >
                      + {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="toolbar-actions" style={{ display: "flex", gap: 8 }}>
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
