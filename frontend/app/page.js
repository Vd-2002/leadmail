"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AuthGate from "./components/AuthGate";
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

const PRESETS = [
  { label: "Concise", text: "Keep it concise, under 120 words" },
  { label: "Conversational", text: "Write in a warm, conversational tone" },
  { label: "Free audit", text: "Mention a complimentary 15-minute audit" },
];

const OAUTH_ERROR_MESSAGES = {
  cancelled: "Google authorization was cancelled. Connect Gmail whenever you're ready.",
  invalid_state: "Your OAuth session expired or had an invalid state. Please try connecting again.",
  session_mismatch: "Session mismatch detected during Google callback. Please sign in and try again.",
  token_exchange_failed: "Google could not complete the authorization exchange. Please try again.",
  insufficient_scope: "Gmail send permission was not granted. Please allow sending emails on Google's consent screen.",
  no_refresh_token: "Google did not return a refresh token. Please try reconnecting and approving consent.",
  identity_unavailable: "Could not read your Gmail address from Google. Please try again.",
  server_error: "An unexpected server error occurred while connecting Gmail. Please try again.",
};

const LOGIN_ERROR_MESSAGES = {
  cancelled: "Google Sign-In was cancelled.",
  invalid_state: "Your Google Sign-In session expired. Please try again.",
  oauth_failed: "Google Sign-In failed. Please try again.",
  token_exchange_failed: "Could not complete Google Sign-In. Please try again.",
  missing_id_token: "Google did not return an identity token. Please try again.",
  invalid_id_token: "Could not verify your Google identity token. Please try again.",
  identity_unavailable: "Could not read your email from Google. Please try again.",
  unverified_email: "Your Google account email must be verified to sign in.",
  account_exists_password:
    "An account with this email already exists using email and password. Please sign in with your password.",
  server_error: "An unexpected server error occurred during Google Sign-In. Please try again.",
};

export default function Home() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");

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
  const [senderSettings, setSenderSettings] = useState({});
  const [gmailStatus, setGmailStatus] = useState({
    connected: false,
    status: "disconnected",
    email: "",
    needs_reconnect: false,
    last_error: "",
  });
  const [oauthNotice, setOauthNotice] = useState(null);

  const stopBatchRef = useRef(false);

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

  const loadUserContext = useCallback(async () => {
    try {
      const [settingsRes, gmailRes] = await Promise.all([
        fetch("/api/settings", { credentials: "include" }),
        fetch("/api/auth/google/status", { credentials: "include" }),
      ]);
      if (settingsRes.ok) {
        setSenderSettings(await settingsRes.json());
      }
      if (gmailRes.ok) {
        setGmailStatus(await gmailRes.json());
      }
    } catch {
      // Handled gracefully by individual calls
    }
  }, []);

  useEffect(() => {
    let loginCode = "";
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      const gmail = params.get("gmail");
      const gmailError = params.get("gmail_error");
      const urlAuthError = params.get("auth_error");
      loginCode = params.get("login_code") || "";

      if (tab === "settings" || gmail || gmailError) {
        setActiveTab("settings");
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
      if (urlAuthError) {
        setAuthError(
          LOGIN_ERROR_MESSAGES[urlAuthError] ||
            "Google Sign-In could not be completed. Please try again."
        );
      }
      if (tab || gmail || gmailError || urlAuthError || loginCode) {
        window.history.replaceState({}, "", "/");
      }
    }

    async function bootstrapAuth() {
      try {
        if (loginCode) {
          const exRes = await fetch("/api/auth/google/exchange", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ code: loginCode }),
          });
          if (exRes.ok) {
            const exData = await exRes.json();
            if (exData?.user) {
              setUser(exData.user);
              await loadUserContext();
              return;
            }
          } else {
            const exErr = await parseResponse(exRes);
            setAuthError(exErr.detail || "Google Sign-In session expired. Please try again.");
            return;
          }
        }

        const meRes = await fetch("/api/auth/me", { credentials: "include" });
        if (meRes.ok) {
          const data = await meRes.json();
          if (data?.user) {
            setUser(data.user);
            await loadUserContext();
          }
        }
      } catch {
        // Handled cleanly on UI
      } finally {
        setAuthLoading(false);
      }
    }

    bootstrapAuth();
  }, [loadUserContext]);

  async function handleAuthenticated(nextUser) {
    setAuthError("");
    setUser(nextUser);
    setErr("");
    await loadUserContext();
  }

  async function handleLogout() {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    } catch {
      // Proceed with local sign-out
    }
    setUser(null);
    setLeads([]);
    setStats(null);
    setFileName("");
    setEmails({});
    setSentIds({});
    setSel(null);
    setSenderSettings({});
    setGmailStatus({
      connected: false,
      status: "disconnected",
      email: "",
      needs_reconnect: false,
      last_error: "",
    });
    setActiveTab("workspace");
  }

  async function saveSettings(next) {
    setErr("");
    try {
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(next),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        const msg = j.detail || "Failed to save profile settings";
        setErr(msg);
        pushToast(msg, "error");
        return;
      }
      setSenderSettings(j);
      pushToast("Profile settings saved");
    } catch {
      pushToast("Could not reach backend API", "error");
    }
  }

  async function clearSettings() {
    setErr("");
    try {
      const r = await fetch("/api/settings", {
        method: "DELETE",
        credentials: "include",
      });
      const j = await parseResponse(r);
      if (r.ok) {
        setSenderSettings(j);
        pushToast("Profile settings reset to defaults");
        return j;
      }
    } catch {
      // Ignore network error
    }
    setSenderSettings({});
    pushToast("Profile settings reset");
    return {};
  }

  async function connectGmail() {
    setErr("");
    try {
      const r = await fetch("/api/auth/google?mode=json", { credentials: "include" });
      const j = await parseResponse(r);
      if (!r.ok || !j.authorization_url) {
        const msg = j.detail || "Could not start Google OAuth authorization.";
        setOauthNotice({ type: "error", message: msg });
        pushToast(msg, "error");
        return;
      }
      window.location.assign(j.authorization_url);
    } catch {
      const msg = "Could not reach the backend server to start Google authorization.";
      setOauthNotice({ type: "error", message: msg });
      pushToast(msg, "error");
    }
  }

  async function disconnectGmail() {
    setErr("");
    try {
      const r = await fetch("/api/auth/google/disconnect", {
        method: "DELETE",
        credentials: "include",
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        const msg = j.detail || "Failed to disconnect Gmail account.";
        setErr(msg);
        pushToast(msg, "error");
        return;
      }
      setGmailStatus({
        connected: false,
        status: "disconnected",
        email: "",
        needs_reconnect: false,
        last_error: "",
      });
      setOauthNotice({ type: "success", message: "Gmail account disconnected." });
      pushToast("Gmail disconnected");
    } catch {
      pushToast("Could not reach backend API", "error");
    }
  }

  async function testGmailConnection() {
    try {
      const r = await fetch("/api/auth/google/test", {
        method: "POST",
        credentials: "include",
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) {
          await loadUserContext();
        }
        return { ok: false, message: j.detail || "Gmail connection test failed." };
      }
      return { ok: true, message: `Gmail API ready for ${j.email}` };
    } catch {
      return { ok: false, message: "Could not reach backend API." };
    }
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
      const r = await fetch("/api/upload", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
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
        credentials: "include",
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
    if (!gmailStatus?.connected) {
      const msg = "Connect your Gmail account in Settings before sending emails.";
      setErr(msg);
      pushToast(msg, "error");
      setActiveTab("settings");
      return;
    }

    setSending((s) => ({ ...s, [lead.id]: true }));
    setErr("");
    try {
      const r = await fetch("/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          to: lead.email,
          subject: mail.subject,
          body: formatFullEmail(mail),
          sender_name: senderSettings.sender_name || undefined,
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) {
          await loadUserContext();
        }
        throw new Error(j.detail || "Failed to send email");
      }
      setSentIds((s) => ({ ...s, [lead.id]: true }));
      pushToast(`Sent to ${lead.email} via ${j.from || gmailStatus.email}`);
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
            {fileName && user && (
              <>
                <span className="brand-sep">/</span>
                <span className="brand-file">{fileName}</span>
              </>
            )}
          </div>

          {user && (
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
                        : gmailStatus?.needs_reconnect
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

              <div className="user-chip">
                <span className="mono-email" style={{ fontSize: 12 }}>
                  {user.email}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleLogout}
                >
                  Sign out
                </button>
              </div>
            </div>
          )}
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

        {authLoading ? (
          <div className="import-wrap">
            <div className="import-card" style={{ textAlign: "center", padding: "48px 24px" }}>
              <SpinnerIcon size={18} />
              <p style={{ margin: "10px 0 0", color: "var(--ink-muted)" }}>Loading LeadMail…</p>
            </div>
          </div>
        ) : !user ? (
          <AuthGate onAuthenticated={handleAuthenticated} initialError={authError} />
        ) : activeTab === "settings" ? (
          <SettingsTab
            user={user}
            settings={senderSettings}
            gmailStatus={gmailStatus}
            oauthNotice={oauthNotice}
            onClearOauthNotice={() => setOauthNotice(null)}
            onConnectGmail={connectGmail}
            onDisconnectGmail={disconnectGmail}
            onTestGmail={testGmailConnection}
            onSave={saveSettings}
            onClear={clearSettings}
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

            <div className="split-pane">
              <LeadList
                leads={filteredLeads}
                selectedId={sel}
                onSelect={setSel}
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
