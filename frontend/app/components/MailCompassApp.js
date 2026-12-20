"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ComposerPanel from "./ComposerPanel";
import ConversationView from "./ConversationView";
import DashboardOverview from "./DashboardOverview";
import FollowupsView from "./FollowupsView";
import {
  CheckIcon,
  CloseIcon,
  SpinnerIcon,
  UploadIcon,
} from "./Icons";
import LandingPage from "./LandingPage";
import LeadList from "./LeadList";
import SentInboxView from "./SentInboxView";
import SettingsTab from "./SettingsTab";
import UploadHero from "./UploadHero";
import { formatFullEmail } from "./helpers";
import { CACHE_VERSION } from "../../lib/profile";

const PRESETS = [
  { label: "Concise", text: "Keep it concise, under 120 words" },
  { label: "Conversational", text: "Write in a warm, conversational tone" },
  { label: "Free audit", text: "Mention a complimentary 15-minute audit" },
];

const OAUTH_ERROR_MESSAGES = {
  cancelled: "Google authorization was cancelled. Try again whenever you're ready.",
  invalid_state: "Your OAuth session expired or failed CSRF validation. Please try signing in again.",
  token_exchange_failed: "Google could not complete the authorization exchange. Please try again.",
  insufficient_scope:
    "Gmail permission was not granted. Please approve the requested Gmail permissions on Google's consent screen.",
  invalid_id_token: "Could not verify your Google account identity token. Please try again.",
  unverified_email: "Your Google account email must be verified to sign in.",
  no_refresh_token:
    "Google did not return a refresh token. Please reconnect and approve offline access.",
  oauth_failed: "Google sign-in failed. Please try again.",
  server_error: "An unexpected server error occurred during Google authentication. Please try again.",
};

const NAV_ITEMS = [
  { key: "dashboard", label: "Dashboard", href: "/dashboard" },
  { key: "leads", label: "Company Leads", href: "/leads" },
  { key: "inbox", label: "Inbox", href: "/inbox" },
  { key: "sent", label: "Sent Emails", href: "/sent" },
  { key: "followups", label: "Follow-ups", href: "/follow-ups" },
  { key: "settings", label: "Settings", href: "/settings" },
];

const TAB_TO_PATH = {
  dashboard: "/dashboard",
  leads: "/leads",
  inbox: "/inbox",
  sent: "/sent",
  followups: "/follow-ups",
  settings: "/settings",
};

const PRESELECT_STORAGE_KEY = "mailcompass_preselected_followups";

function hydrateCompanies(companies = []) {
  const nextEmails = {};
  const nextSentIds = {};
  for (const c of companies) {
    if (c.generated) nextEmails[c.id] = c.generated;
    if (c.status === "sent") nextSentIds[c.id] = true;
  }
  return {
    leads: companies,
    emails: nextEmails,
    sentIds: nextSentIds,
    stats: {
      total: companies.length,
      with_email: companies.filter((c) => Boolean(c.email)).length,
    },
  };
}

export default function MailCompassApp({
  initialTab = "dashboard",
  initialConversationId = null,
}) {
  const router = useRouter();
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [gmailStatus, setGmailStatus] = useState({
    connected: false,
    status: "disconnected",
    email: "",
    hasReadScope: false,
    needsScopeUpgrade: false,
    needsReconnect: false,
    lastError: "",
  });
  const [usage, setUsage] = useState(null);
  const [suppressed, setSuppressed] = useState([]);

  const [activeTab, setActiveTab] = useState(initialTab);
  const [activeConversationId, setActiveConversationId] = useState(
    initialConversationId ? Number(initialConversationId) : null
  );
  const [unreadCount, setUnreadCount] = useState(0);
  const [syncingInbox, setSyncingInbox] = useState(false);
  const [preselectedFollowups, setPreselectedFollowups] = useState(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState(null);
  const [fileName, setFileName] = useState("");
  const [sel, setSel] = useState(null);
  const [checkedIds, setCheckedIds] = useState([]);
  const [emails, setEmails] = useState({});
  const [busy, setBusy] = useState({});
  const [sending, setSending] = useState({});
  const [sentIds, setSentIds] = useState({});
  const [err, setErr] = useState("");
  const [importSummary, setImportSummary] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [extra, setExtra] = useState("");
  const [filter, setFilter] = useState("email");
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [batchProgress, setBatchProgress] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [mobilePane, setMobilePane] = useState("list");
  const [senderSettings, setSenderSettings] = useState({});
  const [oauthNotice, setOauthNotice] = useState(null);
  const [authNotice, setAuthNotice] = useState(null);
  const [versionInfo, setVersionInfo] = useState({
    frontendSha: "…",
    backendSha: "…",
    cacheVersion: CACHE_VERSION,
  });

  const stopBatchRef = useRef(false);
  const companiesLoadedRef = useRef(false);
  const patchTimersRef = useRef({});

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (authenticated && activeTab === "leads" && !companiesLoadedRef.current) {
      companiesLoadedRef.current = true;
      loadCompanies(true);
    }
  }, [authenticated, activeTab, loadCompanies]);

  useEffect(() => {
    setActiveConversationId(
      initialConversationId ? Number(initialConversationId) : null
    );
  }, [initialConversationId]);

  useEffect(() => {
    if (initialTab === "followups" && typeof window !== "undefined") {
      try {
        const raw = window.sessionStorage.getItem(PRESELECT_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          window.sessionStorage.removeItem(PRESELECT_STORAGE_KEY);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setPreselectedFollowups(parsed);
          }
        }
      } catch {
        // ignore storage errors
      }
    }
  }, [initialTab]);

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
    }, 3600);
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const res = await fetch("/api/gmail/sync", { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(Number(data.unreadCount || 0));
      }
    } catch {
      // ignore
    }
  }, []);

  const loadCompanies = useCallback(async (selectFirst = false) => {
    const res = await fetch("/api/companies", { credentials: "include" });
    if (!res.ok) return;
    const data = await res.json();
    const list = Array.isArray(data.companies) ? data.companies : [];
    const hydrated = hydrateCompanies(list);
    setLeads(hydrated.leads);
    setEmails(hydrated.emails);
    setSentIds(hydrated.sentIds);
    setStats(hydrated.stats);
    setCheckedIds((prev) => prev.filter((id) => list.some((c) => c.id === id)));
    setSel((prev) => {
      if (!selectFirst && prev && list.some((c) => c.id === prev)) return prev;
      const first = list.find((l) => l.email) || list[0];
      return first ? first.id : null;
    });
  }, []);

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
        // Run all independent bootstrap calls in parallel instead of sequentially
        const [connRes, setRes, statusRes, unreadRes] = await Promise.all([
          fetch("/api/email/connection", { credentials: "include" }),
          fetch("/api/settings", { credentials: "include" }),
          fetch("/api/email/status", { credentials: "include" }),
          fetch("/api/gmail/sync", { credentials: "include" }),
        ]);

        if (connRes.ok) {
          const conn = await connRes.json();
          setGmailStatus({
            connected: Boolean(conn.connected),
            status: conn.status || "disconnected",
            email: conn.email || "",
            hasReadScope: Boolean(conn.hasReadScope),
            needsScopeUpgrade: Boolean(conn.needsScopeUpgrade),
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
        if (unreadRes.ok) {
          const u = await unreadRes.json();
          setUnreadCount(Number(u.unreadCount || 0));
        }

        // Only load companies when on the /leads route (avoids wasting DB queries on /dashboard, /inbox, /sent, /follow-ups, /settings)
        if (!companiesLoadedRef.current && initialTab === "leads") {
          companiesLoadedRef.current = true;
          await loadCompanies(true);
        }
      } else {
        setUsage(null);
        setSuppressed([]);
        setSenderSettings({});
        setUnreadCount(0);
        companiesLoadedRef.current = false;
      }
    } catch {
      // Handled gracefully
    } finally {
      setSessionLoaded(true);
    }
  }, [loadCompanies, refreshUnreadCount]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      const gmail = params.get("gmail");
      const gmailError = params.get("gmail_error");
      const authError = params.get("auth_error");

      if (tab === "settings" || gmailError) {
        setActiveTab("settings");
      } else if (["dashboard", "leads", "inbox", "sent", "followups"].includes(tab)) {
        setActiveTab(tab);
      } else if (tab === "workspace") {
        setActiveTab("leads");
      }

      if (gmail === "connected") {
        setOauthNotice({
          type: "success",
          message: "Gmail account connected successfully. Sending and reply sync are now enabled.",
        });
      } else if (gmailError) {
        setOauthNotice({
          type: "error",
          message:
            OAUTH_ERROR_MESSAGES[gmailError] ||
            "Could not connect your Gmail account. Please try again.",
        });
      }

      if (authError) {
        setAuthNotice(
          OAUTH_ERROR_MESSAGES[authError] ||
            "Google sign-in could not be completed. Please try again."
        );
      }

      if (gmail || gmailError || authError || tab) {
        window.history.replaceState({}, "", window.location.pathname);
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

  function navigateTo(tabKey) {
    setMobileNavOpen(false);
    const target = TAB_TO_PATH[tabKey] || "/dashboard";
    router.push(target);
  }

  function openConversation(id) {
    setMobileNavOpen(false);
    router.push(`/conversations/${encodeURIComponent(id)}`);
  }

  async function syncInbox() {
    setSyncingInbox(true);
    try {
      const res = await fetch("/api/gmail/sync", {
        method: "POST",
        headers: authHeaders(),
        credentials: "include",
      });
      const data = await parseResponse(res);
      if (!res.ok) {
        if (data.needsScopeUpgrade) {
          setGmailStatus((g) => ({ ...g, needsScopeUpgrade: true }));
        }
        pushToast(data.detail || "Gmail sync failed.", "error");
        return;
      }
      if (typeof data.unreadCount === "number") setUnreadCount(data.unreadCount);
      pushToast(
        data.newReplies > 0
          ? `Synced ${data.newReplies} new ${data.newReplies === 1 ? "reply" : "replies"}!`
          : `Inbox up to date (${data.syncedThreads || 0} threads checked).`
      );
    } catch {
      pushToast("Could not sync inbox. Please try again.", "error");
    } finally {
      setSyncingInbox(false);
    }
  }

  async function signInWithGoogle() {
    setAuthNotice(null);
    window.location.assign("/api/auth/google?intent=login&tab=dashboard");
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
    setStats(null);
    setSel(null);
    setCheckedIds([]);
    setFileName("");
    setImportSummary(null);
    setActiveConversationId(null);
    companiesLoadedRef.current = false;
    pushToast("Signed out");
    router.push("/");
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
      setStats(null);
      setSel(null);
      setCheckedIds([]);
      setActiveConversationId(null);
      companiesLoadedRef.current = false;
      pushToast("Your MailCompass account has been deleted.");
      router.push("/");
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
    if (!file) return;
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!["csv", "xlsx", "xls"].includes(ext)) {
      const msg = "Invalid file format. Please upload a .csv, .xlsx, or .xls file.";
      setErr(msg);
      pushToast(msg, "error");
      return;
    }
    if (file.size === 0) {
      const msg = "The selected file is empty.";
      setErr(msg);
      pushToast(msg, "error");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      const msg = "File is too large (maximum 10 MB allowed).";
      setErr(msg);
      pushToast(msg, "error");
      return;
    }

    setUploading(true);
    setErr("");
    setImportSummary(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await parseResponse(r);
      if (!r.ok) throw new Error(j.detail || "Could not parse uploaded file.");

      const parsedRows = Array.isArray(j.leads) ? j.leads : [];
      if (parsedRows.length === 0) {
        throw new Error("The uploaded file contains no company rows.");
      }

      const impRes = await fetch("/api/companies", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({ rows: parsedRows }),
      });
      const imp = await parseResponse(impRes);
      if (!impRes.ok) {
        if (impRes.status === 401) await refreshAccountState();
        throw new Error(imp.detail || "Failed to save imported companies.");
      }

      const hydrated = hydrateCompanies(imp.companies || []);
      setLeads(hydrated.leads);
      setEmails(hydrated.emails);
      setSentIds(hydrated.sentIds);
      setStats(hydrated.stats);
      setFileName(file.name);
      const first = hydrated.leads.find((l) => l.email) || hydrated.leads[0];
      setSel(first ? first.id : null);

      const summary = {
        fileName: file.name,
        totalRows: imp.totalRows ?? parsedRows.length,
        imported: imp.imported ?? 0,
        skipped: imp.skipped ?? 0,
        duplicates: imp.duplicates ?? 0,
        invalid: imp.invalid ?? 0,
      };
      setImportSummary(summary);
      pushToast(
        `Imported ${summary.imported} of ${summary.totalRows} rows from ${file.name}`
      );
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
      if (filter === "pending" && (emails[l.id] || sentIds[l.id])) return false;
      if (filter === "drafted" && !emails[l.id]) return false;
      if (filter === "sent" && !sentIds[l.id]) return false;
      if (!q) return true;
      return (
        (l.name || "").toLowerCase().includes(q) ||
        (l.email || "").toLowerCase().includes(q) ||
        (l.address || "").toLowerCase().includes(q) ||
        (l.contact_name || "").toLowerCase().includes(q)
      );
    });
  }, [leads, filter, search, emails, sentIds]);

  const persistGeneratedEmail = useCallback(
    async (companyId, mailObj, explicitStatus) => {
      if (!companyId || !mailObj) return;
      const nextStatus =
        explicitStatus ||
        (mailObj.no_fit || mailObj.matched_offer === "no_fit"
          ? "no_fit"
          : mailObj.needs_review || mailObj.status === "needs_review"
          ? "needs_review"
          : "drafted");
      try {
        const res = await fetch(`/api/companies/${encodeURIComponent(companyId)}`, {
          method: "PATCH",
          headers: authHeaders({ "Content-Type": "application/json" }),
          credentials: "include",
          body: JSON.stringify({
            subject: mailObj.subject || "",
            body: mailObj.body || "",
            meta: mailObj,
            status: nextStatus,
          }),
        });
        if (res.status === 404) {
          pushToast("This company record has expired and was removed.", "error");
          await loadCompanies();
        }
      } catch {
        // Non-fatal
      }
    },
    [csrfToken, loadCompanies, pushToast]
  );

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
      setEmails((e) => ({ ...e, [lead.id]: j }));
      await persistGeneratedEmail(lead.id, j);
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

  function patchEmail(id, fieldOrPatch, maybeValue) {
    const patch =
      typeof fieldOrPatch === "string"
        ? { [fieldOrPatch]: maybeValue }
        : fieldOrPatch || {};
    setEmails((prev) => {
      const nextMail = { ...(prev[id] || {}), ...patch };
      if (patchTimersRef.current[id]) clearTimeout(patchTimersRef.current[id]);
      patchTimersRef.current[id] = setTimeout(() => {
        persistGeneratedEmail(id, nextMail, sentIds[id] ? "sent" : undefined);
      }, 600);
      return { ...prev, [id]: nextMail };
    });
  }

  async function sendEmail(lead, mailArg, options = {}) {
    const mail = mailArg || emails[lead.id];
    if (!mail || !lead.email) return;
    if (!gmailStatus?.connected) {
      pushToast("Connect Gmail in Settings before sending.", "error");
      navigateTo("settings");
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
          cc: options.cc || [],
          bcc: options.bcc || [],
          replyTo: options.replyTo || "",
          attachments: options.attachments || [],
          includeUnsubscribe: Boolean(options.includeUnsubscribe),
          subject: mail.subject,
          body: formatFullEmail(mail),
          companyId: lead.id,
          companyName: lead.name || lead.company_name || "",
          companyWebsite: lead.website || "",
          recipientName: lead.contact_name || lead.name || "",
          recipientId: String(lead.id),
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) await refreshAccountState();
        if (j.code === "company_expired") await loadCompanies();
        throw new Error(j.detail || "Send failed");
      }
      setSentIds((s) => ({ ...s, [lead.id]: true }));
      pushToast(`Sent email to ${lead.email} (saved in Sent Emails)`);
      await refreshAccountState();
    } catch (x) {
      setErr(x.message);
      pushToast(x.message, "error");
    } finally {
      setSending((s) => ({ ...s, [lead.id]: false }));
    }
  }

  function requestDeleteOne(company) {
    if (!company) return;
    setConfirmDialog({
      title: "Delete company?",
      message: `Permanently delete "${company.name || company.email}" and its unsent draft? Sent emails and conversation history will remain intact.`,
      confirmLabel: "Delete company",
      onConfirm: async () => {
        const res = await fetch(`/api/companies/${encodeURIComponent(company.id)}`, {
          method: "DELETE",
          headers: authHeaders(),
          credentials: "include",
        });
        if (!res.ok) {
          const data = await parseResponse(res);
          throw new Error(data.detail || "Failed to delete company.");
        }
        await loadCompanies();
        pushToast(`Deleted ${company.name || company.email}`);
      },
    });
  }

  function requestDeleteSelected() {
    if (checkedIds.length === 0) return;
    const count = checkedIds.length;
    const idsToDelete = [...checkedIds];
    setConfirmDialog({
      title: `Delete ${count} selected ${count === 1 ? "company" : "companies"}?`,
      message: `This will delete ${count} selected imported ${count === 1 ? "company" : "companies"} and unsent drafts. Sent emails and conversation history will remain available.`,
      confirmLabel: `Delete ${count}`,
      onConfirm: async () => {
        const res = await fetch("/api/companies/bulk-delete", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          credentials: "include",
          body: JSON.stringify({ ids: idsToDelete }),
        });
        if (!res.ok) {
          const data = await parseResponse(res);
          throw new Error(data.detail || "Failed to delete selected companies.");
        }
        setCheckedIds([]);
        await loadCompanies();
        pushToast(`Deleted ${count} selected ${count === 1 ? "company" : "companies"}`);
      },
    });
  }

  function requestClearImportedData() {
    setConfirmDialog({
      title: "Clear Imported Data?",
      message:
        "This will permanently delete your imported company records and unsent generated emails. Your sent emails, received replies, conversations, and follow-up history will remain available.",
      confirmLabel: "Clear Imported Data",
      onConfirm: async () => {
        const res = await fetch("/api/companies", {
          method: "DELETE",
          headers: authHeaders(),
          credentials: "include",
        });
        if (!res.ok) {
          const data = await parseResponse(res);
          throw new Error(data.detail || "Failed to clear imported data.");
        }
        setLeads([]);
        setStats(null);
        setFileName("");
        setEmails({});
        setSentIds({});
        setSel(null);
        setCheckedIds([]);
        setImportSummary(null);
        pushToast("Imported company data cleared. Sent emails & replies remain intact.");
      },
    });
  }

  async function runConfirmedAction() {
    if (!confirmDialog?.onConfirm) return;
    setConfirmBusy(true);
    setErr("");
    try {
      await confirmDialog.onConfirm();
      setConfirmDialog(null);
    } catch (e) {
      setErr(e.message || "Action failed.");
      pushToast(e.message || "Action failed.", "error");
    } finally {
      setConfirmBusy(false);
    }
  }

  function toggleCheck(id) {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAll(visibleIds) {
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => checkedIds.includes(id));
    if (allSelected) {
      const visibleSet = new Set(visibleIds);
      setCheckedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setCheckedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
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
        {authNotice && (
          <div
            role="alert"
            style={{
              position: "fixed",
              top: 16,
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 60,
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#991B1B",
              padding: "10px 16px",
              borderRadius: 8,
              display: "flex",
              alignItems: "center",
              gap: 12,
              fontSize: 13.5,
              boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
              maxWidth: "92vw",
            }}
          >
            <span>{authNotice}</span>
            <button
              type="button"
              onClick={() => setAuthNotice(null)}
              aria-label="Dismiss authentication error"
              style={{
                background: "transparent",
                border: 0,
                cursor: "pointer",
                color: "#991B1B",
                display: "flex",
              }}
            >
              <CloseIcon size={14} />
            </button>
          </div>
        )}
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
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#F8FAFC" }}>
      {/* Top Header (larger logo for inner pages only) */}
      <header className="topbar" style={{ position: "sticky", top: 0, zIndex: 30, minHeight: 68 }}>
        <div className="topbar-inner" style={{ maxWidth: "none", padding: "8px 20px", minHeight: 68 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm md:hidden"
              onClick={() => setMobileNavOpen((o) => !o)}
              aria-label="Toggle navigation menu"
            >
              {mobileNavOpen ? "✕" : "☰"}
            </button>
            <Link href="/dashboard" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
              <img
                src="/media/mailcompass-logo.png"
                alt="MailCompass"
                style={{ height: 44, width: "auto", objectFit: "contain" }}
              />
            </Link>
            {fileName && activeTab === "leads" && !activeConversationId && (
              <>
                <span className="brand-sep">/</span>
                <span className="brand-file">{fileName}</span>
              </>
            )}
          </div>

          <div className="topbar-right">
            {stats && activeTab === "leads" && !activeConversationId && (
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

            {leads.length > 0 && activeTab === "leads" && !activeConversationId && (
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
                  {uploading ? "Uploading…" : "Import Excel/CSV"}
                </label>
              </>
            )}
          </div>
        </div>
      </header>

      <div style={{ display: "flex", flex: 1, minHeight: 0, position: "relative" }}>
        {/* Responsive Sidebar with real Next.js page links */}
        <aside
          className={`${mobileNavOpen ? "flex" : "hidden"} md:flex`}
          style={{
            width: 224,
            flexShrink: 0,
            background: "#fff",
            borderRight: "1px solid #E2E8F0",
            flexDirection: "column",
            padding: "14px 10px",
            gap: 4,
            ...(mobileNavOpen
              ? {
                  position: "fixed",
                  top: 68,
                  bottom: 0,
                  left: 0,
                  zIndex: 40,
                  boxShadow: "0 10px 30px rgba(0,0,0,0.12)",
                }
              : {}),
          }}
          aria-label="Sidebar navigation"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = !activeConversationId && activeTab === item.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  width: "100%",
                  padding: "9px 12px",
                  borderRadius: 8,
                  textDecoration: "none",
                  fontSize: 13.5,
                  fontWeight: isActive ? 600 : 500,
                  background: isActive ? "#EFF6FF" : "transparent",
                  color: isActive ? "#1D4ED8" : "#334155",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  {item.key === "settings" && (
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        background: gmailStatus?.connected
                          ? "#16A34A"
                          : gmailStatus?.needsReconnect
                          ? "#D97706"
                          : "#CBD5E1",
                      }}
                    />
                  )}
                  {item.label}
                </span>
                {item.key === "inbox" && unreadCount > 0 && (
                  <span
                    className="tabular"
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      background: "#16A34A",
                      color: "#fff",
                      borderRadius: 999,
                      padding: "1px 7px",
                    }}
                  >
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}

          <div style={{ marginTop: "auto", padding: "12px 10px 4px", borderTop: "1px solid #F1F5F9", fontSize: 12, color: "#64748B" }}>
            <div style={{ fontWeight: 500, color: "#0F172A", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {user?.name || user?.email}
            </div>
            <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontSize: 11 }}>
              {user?.email}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="link-btn"
              style={{ fontSize: 12, marginTop: 8, padding: 0, color: "#475569" }}
            >
              Sign out
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main style={{ flex: 1, minWidth: 0, padding: 20, maxWidth: 1400, margin: "0 auto", width: "100%" }}>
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

          {activeConversationId ? (
            <ConversationView
              conversationId={activeConversationId}
              csrfToken={csrfToken}
              senderSettings={senderSettings}
              gmailStatus={gmailStatus}
              onBack={() => router.back()}
              onToast={pushToast}
              onRefreshCounts={refreshUnreadCount}
              onOpenSettings={() => navigateTo("settings")}
            />
          ) : activeTab === "dashboard" ? (
            <DashboardOverview
              onNavigate={navigateTo}
              onOpenConversation={openConversation}
              onSyncInbox={syncInbox}
              syncing={syncingInbox}
              gmailStatus={gmailStatus}
              onReconnectGmail={connectGmail}
            />
          ) : activeTab === "inbox" ? (
            <SentInboxView
              mode="inbox"
              csrfToken={csrfToken}
              gmailStatus={gmailStatus}
              syncing={syncingInbox}
              onSyncInbox={syncInbox}
              onReconnectGmail={connectGmail}
              onOpenConversation={openConversation}
              onUnreadChange={setUnreadCount}
            />
          ) : activeTab === "sent" ? (
            <SentInboxView
              mode="sent"
              csrfToken={csrfToken}
              gmailStatus={gmailStatus}
              syncing={syncingInbox}
              onSyncInbox={syncInbox}
              onReconnectGmail={connectGmail}
              onOpenConversation={openConversation}
              onBulkFollowup={(selectedConvs) => {
                try {
                  window.sessionStorage.setItem(
                    PRESELECT_STORAGE_KEY,
                    JSON.stringify(selectedConvs)
                  );
                } catch {
                  // ignore
                }
                router.push("/follow-ups");
              }}
              onUnreadChange={setUnreadCount}
            />
          ) : activeTab === "followups" ? (
            <FollowupsView
              csrfToken={csrfToken}
              senderSettings={senderSettings}
              preselected={preselectedFollowups}
              onClearPreselected={() => setPreselectedFollowups(null)}
              onOpenConversation={openConversation}
              onToast={pushToast}
              onRefreshCounts={refreshUnreadCount}
            />
          ) : activeTab === "settings" ? (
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
              onBackToWorkspace={() => navigateTo("leads")}
              versionInfo={versionInfo}
              csrfToken={csrfToken}
            />
          ) : leads.length === 0 ? (
            <UploadHero onFileSelect={handleFileUpload} uploading={uploading} />
          ) : (
            <div className="workspace-frame">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "8px 14px",
                  background: "#F8FAFC",
                  borderBottom: "1px solid var(--border, #e5e7eb)",
                  fontSize: 12.5,
                  color: "var(--ink-muted, #64748b)",
                  flexWrap: "wrap",
                }}
              >
                <span>
                  Imported company data is automatically deleted 24 hours after import. Sent emails &amp; conversations stay permanently.
                </span>
                {importSummary && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                    <span>
                      <strong>{importSummary.fileName}:</strong>{" "}
                      {importSummary.totalRows} rows ·{" "}
                      <strong>{importSummary.imported}</strong> imported ·{" "}
                      {importSummary.skipped} skipped ·{" "}
                      {importSummary.duplicates} duplicates ·{" "}
                      {importSummary.invalid} invalid
                    </span>
                    <button
                      type="button"
                      className="clear-btn"
                      onClick={() => setImportSummary(null)}
                      aria-label="Dismiss import summary"
                    >
                      <CloseIcon size={12} />
                    </button>
                  </span>
                )}
              </div>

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
                          setExtra((prev) =>
                            prev.trim() ? `${prev.trim()}; ${p.text}` : p.text
                          )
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
                    className="btn btn-danger btn-sm"
                    onClick={requestClearImportedData}
                  >
                    Clear Imported Data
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
                  checkedIds={checkedIds}
                  onToggleCheck={toggleCheck}
                  onToggleSelectAll={toggleSelectAll}
                  onDeleteOne={requestDeleteOne}
                  onDeleteSelected={requestDeleteSelected}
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
                  onOpenSettings={() => navigateTo("settings")}
                  onBackToList={() => setMobilePane("list")}
                  onGenerate={generateOne}
                  onPatch={patchEmail}
                  onSend={sendEmail}
                  onDelete={requestDeleteOne}
                  onCopySuccess={() => pushToast("Copied to clipboard")}
                />
              </div>
            </div>
          )}
        </main>
      </div>

      {confirmDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 100,
            padding: 16,
          }}
          onClick={() => !confirmBusy && setConfirmDialog(null)}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: 12,
              maxWidth: 420,
              width: "100%",
              padding: 24,
              boxShadow: "0 20px 50px rgba(15,23,42,0.2)",
              border: "1px solid #e2e8f0",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="confirm-dialog-title"
              style={{ margin: "0 0 8px", fontSize: 17, fontWeight: 600 }}
            >
              {confirmDialog.title}
            </h3>
            <p
              style={{
                margin: "0 0 20px",
                fontSize: 13.5,
                lineHeight: 1.5,
                color: "#475569",
              }}
            >
              {confirmDialog.message}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={confirmBusy}
                onClick={runConfirmedAction}
              >
                {confirmBusy ? "Deleting…" : confirmDialog.confirmLabel || "Confirm"}
              </button>
            </div>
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
