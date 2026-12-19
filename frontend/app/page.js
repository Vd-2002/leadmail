"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ComposerPanel from "./components/ComposerPanel";
import {
  CheckIcon,
  CloseIcon,
  LogoMark,
  SpinnerIcon,
  UploadIcon,
} from "./components/Icons";
import LandingPage from "./components/LandingPage";
import LeadList from "./components/LeadList";
import OnboardingFlow from "./components/OnboardingFlow";
import SettingsTab from "./components/SettingsTab";
import UploadHero from "./components/UploadHero";
import { formatFullEmail } from "./components/helpers";
import {
  CACHE_VERSION,
  computeProfileHash,
  isProfileComplete,
  normalizeProfile,
} from "../lib/profile";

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
  const [activeCampaign, setActiveCampaign] = useState(null);
  const [campaignBusy, setCampaignBusy] = useState(false);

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
  const pauseCampaignRef = useRef(false);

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
          if (Array.isArray(st.campaigns) && st.campaigns.length > 0) {
            const latest = st.campaigns[0];
            if (latest.status === "active" || latest.status === "paused") {
              setActiveCampaign(latest);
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
      const welcome = params.get("welcome");
      const authParam = params.get("auth");

      if (tab === "onboarding") {
        setActiveTab("onboarding");
      } else if (tab === "settings" || gmail || gmailError) {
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
      } else if (welcome === "1") {
        pushToast("Welcome to LeadMail! Complete your quick setup to get started.");
      } else if (authParam === "success") {
        pushToast("Signed in to LeadMail");
      }

      if (tab || gmail || gmailError || welcome || authParam) {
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

  function handleSelectLead(id) {
    setSel(id);
    setMobilePane("composer");
    if (typeof window !== "undefined" && window.innerWidth <= 900) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function authHeaders(extraHeaders = {}) {
    return {
      ...extraHeaders,
      ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
    };
  }

  async function signInWithGoogle() {
    setErr("");
    try {
      const r = await fetch(`/api/auth/google?mode=json&intent=login&tab=workspace`, {
        credentials: "include",
      });
      const j = await parseResponse(r);
      if (!r.ok || !j.authorizationUrl) {
        const msg = j.detail || "Could not start Google Sign-In.";
        pushToast(msg, "error");
        return;
      }
      window.location.assign(j.authorizationUrl);
    } catch {
      pushToast("Could not start Google Sign-In. Please try again.", "error");
    }
  }

  async function connectGmail() {
    setErr("");
    try {
      const targetTab = activeTab === "onboarding" ? "onboarding" : "settings";
      const r = await fetch(
        `/api/auth/google?mode=json&intent=gmail&tab=${encodeURIComponent(targetTab)}`,
        {
          credentials: "include",
        }
      );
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

  async function handleDeleteAccount() {
    setErr("");
    try {
      const r = await fetch("/api/auth/account", {
        method: "DELETE",
        headers: authHeaders(),
        credentials: "include",
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        const msg = j.detail || "Could not delete account.";
        setErr(msg);
        pushToast(msg, "error");
        return;
      }
      setAuthenticated(false);
      setUser(null);
      setCsrfToken("");
      setSenderSettings({});
      setLeads([]);
      setEmails({});
      setActiveTab("workspace");
      pushToast("Your LeadMail account has been deleted.");
    } catch {
      pushToast("Could not delete account. Please try again.", "error");
    }
  }

  async function disconnectGmail() {
    setErr("");
    try {
      const r = await fetch("/api/auth/disconnect", {
        method: "POST",
        headers: authHeaders(),
        credentials: "include",
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        const msg = j.detail || "Failed to disconnect Gmail.";
        setErr(msg);
        pushToast(msg, "error");
        return;
      }
      setGmailStatus({
        connected: false,
        status: "disconnected",
        email: "",
        needsReconnect: false,
        lastError: "",
      });
      setOauthNotice({ type: "success", message: "Gmail account disconnected." });
      pushToast("Gmail disconnected");
    } catch {
      pushToast("Could not disconnect Gmail", "error");
    }
  }

  async function verifyGmailConnection() {
    try {
      const r = await fetch("/api/email/connection?verify=1", {
        credentials: "include",
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        await refreshAccountState();
        return { ok: false, message: j.detail || "Gmail token check failed." };
      }
      if (j.usage) setUsage(j.usage);
      return { ok: true, message: `Gmail API verified for ${j.email}` };
    } catch {
      return { ok: false, message: "Could not verify Gmail connection." };
    }
  }

  async function handleLogout() {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: authHeaders(),
        credentials: "include",
      });
    } catch {
      // Proceed locally
    }
    setAuthenticated(false);
    setUser(null);
    setCsrfToken("");
    setGmailStatus({
      connected: false,
      status: "disconnected",
      email: "",
      needsReconnect: false,
      lastError: "",
    });
    setUsage(null);
    setSuppressed([]);
    setSenderSettings({});
    setActiveCampaign(null);
    pushToast("Signed out");
  }

  async function saveSettings(next) {
    setErr("");
    try {
      const normalized = normalizeProfile(next);
      const nextHash = await computeProfileHash(normalized);
      const existingFreshPersona =
        senderSettings?.persona &&
        senderSettings?.persona_profile_hash === nextHash &&
        senderSettings?.cache_version === CACHE_VERSION
          ? senderSettings.persona
          : null;

      let persona = existingFreshPersona;
      let personaWarning = "";

      if (!persona) {
        try {
          const pr = await fetch("/api/persona", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(normalized),
          });
          const pj = await parseResponse(pr);
          if (pr.ok && pj && typeof pj === "object" && !pj.detail) {
            persona = pj;
          } else {
            persona = null;
            personaWarning =
              "Profile saved, but AI persona generation failed. Email generation will use your raw profile.";
          }
        } catch {
          persona = null;
          personaWarning =
            "Profile saved, but AI persona service was unreachable. Email generation will use your raw profile.";
        }
      }

      const r = await fetch("/api/settings", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({
          ...normalized,
          persona,
          persona_profile_hash: persona ? nextHash : "",
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        const msg = j.detail || "Failed to save profile settings";
        setErr(msg);
        pushToast(msg, "error");
        return { ok: false, message: msg, errors: j.errors || {} };
      }

      const storedHash = await computeProfileHash(normalizeProfile(j));
      if (storedHash !== nextHash) {
        const msg = "Stored profile did not match submitted values. Please try again.";
        setErr(msg);
        pushToast(msg, "error");
        return { ok: false, message: msg };
      }

      setSenderSettings(j);
      setEmails({}); // Invalidate any drafts generated under an older profile/cache
      pushToast(
        personaWarning ? "Profile saved (persona fallback active)" : "Sender profile saved",
        personaWarning ? "info" : "success"
      );
      return { ok: true, saved: j, personaWarning };
    } catch {
      const msg = "Could not save settings";
      pushToast(msg, "error");
      return { ok: false, message: msg };
    }
  }

  async function cleanupLegacySettings() {
    setErr("");
    try {
      const r = await fetch("/api/settings?mode=legacy", {
        method: "DELETE",
        headers: authHeaders(),
        credentials: "include",
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        pushToast(j.detail || "Could not remove old settings", "error");
        return false;
      }
      setSenderSettings(j);
      setEmails({});
      pushToast("Removed legacy settings keys");
      return true;
    } catch {
      pushToast("Could not remove old settings", "error");
      return false;
    }
  }

  async function resetAllSettings() {
    setErr("");
    try {
      const r = await fetch("/api/settings", {
        method: "DELETE",
        headers: authHeaders(),
        credentials: "include",
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        pushToast(j.detail || "Could not reset settings", "error");
        return false;
      }
      setSenderSettings(j);
      setEmails({});
      pushToast("All saved settings reset");
      return true;
    } catch {
      pushToast("Could not reset settings", "error");
      return false;
    }
  }

  async function mergeSuppressions(emailsList) {
    if (!Array.isArray(emailsList) || emailsList.length === 0) return 0;
    const existing = new Set(
      (suppressed || [])
        .map((e) => String(typeof e === "string" ? e : e?.email || "").trim().toLowerCase())
        .filter(Boolean)
    );
    const toAdd = Array.from(
      new Set(
        emailsList
          .map((e) => String(e || "").trim().toLowerCase())
          .filter((e) => e && !existing.has(e))
      )
    );
    if (toAdd.length === 0) return 0;

    let latestSuppressed = suppressed || [];
    let addedCount = 0;
    for (const email of toAdd) {
      try {
        const r = await fetch("/api/unsubscribe", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          credentials: "include",
          body: JSON.stringify({ email, reason: "import" }),
        });
        const j = await parseResponse(r);
        if (r.ok && Array.isArray(j.suppressed)) {
          latestSuppressed = j.suppressed;
          addedCount += 1;
        }
      } catch {}
    }
    setSuppressed(latestSuppressed);
    if (addedCount > 0) {
      pushToast(`Merged ${addedCount} email(s) into suppression list`);
    }
    return addedCount;
  }

  async function addSuppression(email) {
    try {
      const r = await fetch("/api/unsubscribe", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({ email, reason: "manual" }),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        pushToast(j.detail || "Could not suppress email", "error");
        return false;
      }
      setSuppressed(j.suppressed || []);
      pushToast(`${j.email} added to suppression list`);
      return true;
    } catch {
      pushToast("Could not update suppression list", "error");
      return false;
    }
  }

  async function removeSuppression(email) {
    try {
      const r = await fetch("/api/unsubscribe", {
        method: "DELETE",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({ email }),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        pushToast(j.detail || "Could not remove suppressed email", "error");
        return;
      }
      setSuppressed(j.suppressed || []);
      pushToast(`${j.email} removed from suppression list`);
    } catch {
      pushToast("Could not update suppression list", "error");
    }
  }

  // Existing Python FastAPI file upload (unchanged)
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

  // Python FastAPI AI email generation (requires complete Sender Profile)
  async function generateOne(lead) {
    const profile = normalizeProfile(senderSettings);
    if (!isProfileComplete(profile)) {
      const msg = "Complete your Sender Profile in Settings first.";
      setErr(msg);
      pushToast(msg, "error");
      return false;
    }

    setBusy((b) => ({ ...b, [lead.id]: true }));
    setErr("");
    try {
      const profileHash = await computeProfileHash(profile);
      const freshPersona =
        senderSettings?.persona_profile_hash === profileHash &&
        senderSettings?.cache_version === CACHE_VERSION
          ? senderSettings?.persona || null
          : null;

      const r = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead,
          extra_instructions: extra,
          sender_profile: profile,
          persona: freshPersona,
          profile_hash: profileHash,
          cache_version: CACHE_VERSION,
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

  const sendableDrafts = useMemo(
    () =>
      leads.filter(
        (l) =>
          l.email &&
          emails[l.id] &&
          !emails[l.id].no_fit &&
          emails[l.id].matched_offer !== "no_fit" &&
          !sentIds[l.id]
      ),
    [leads, emails, sentIds]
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

  // Send single email via Next.js Gmail API route
  async function sendEmail(lead, mail, options = {}) {
    if (!authenticated || !gmailStatus?.connected) {
      const msg = "Connect your Gmail account before sending emails.";
      setErr(msg);
      pushToast(msg, "error");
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
          cc: options.cc || "",
          bcc: options.bcc || "",
          replyTo: options.replyTo || "",
          attachments: options.attachments || [],
          includeUnsubscribe: options.includeUnsubscribe !== false,
          subject: mail.subject,
          body: formatFullEmail(mail),
          variables: {
            name: lead.name || "",
            email: lead.email || "",
            address: lead.address || "",
          },
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) {
          await refreshAccountState();
        }
        throw new Error(j.detail || "Failed to send email");
      }
      setSentIds((s) => ({ ...s, [lead.id]: true }));
      if (typeof j.sentToday === "number") {
        setUsage((prev) => ({
          ...(prev || {}),
          sentToday: j.sentToday,
          dailyLimit: j.dailyLimit,
          remainingToday: j.remainingToday,
        }));
      }
      pushToast(`Sent to ${lead.email} from ${j.from}`);
    } catch (x) {
      setErr(x.message);
      pushToast(x.message, "error");
    } finally {
      setSending((s) => ({ ...s, [lead.id]: false }));
    }
  }

  async function runCampaignBatches(initialData) {
    let current = initialData.campaign;
    let items = initialData.items || [];
    setActiveCampaign(current);
    syncSentFromCampaignItems(items);

    while (
      current &&
      current.status === "active" &&
      current.pendingCount > 0 &&
      !pauseCampaignRef.current
    ) {
      const r = await fetch("/api/email/bulk", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({
          action: "process",
          campaignId: current.id,
          batchSize: 5,
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) {
        setErr(j.detail || "Campaign batch paused due to an error.");
        pushToast(j.detail || "Campaign paused", "error");
        if (r.status === 401 || r.status === 403) await refreshAccountState();
        break;
      }
      current = j.campaign;
      items = j.items || [];
      setActiveCampaign(current);
      if (j.usage) setUsage(j.usage);
      syncSentFromCampaignItems(items);
    }

    if (current?.status === "completed") {
      pushToast(`Campaign finished: ${current.sentCount} sent, ${current.failedCount} failed.`);
    }
  }

  function syncSentFromCampaignItems(items) {
    const nextSent = {};
    for (const it of items) {
      if (it.status === "sent" && it.recipientId !== undefined) {
        nextSent[Number(it.recipientId)] = true;
      }
    }
    if (Object.keys(nextSent).length > 0) {
      setSentIds((prev) => ({ ...prev, ...nextSent }));
    }
  }

  async function startBulkCampaign() {
    if (!authenticated || !gmailStatus?.connected) {
      const msg = "Connect your Gmail account before sending emails.";
      setErr(msg);
      pushToast(msg, "error");
      return;
    }
    if (sendableDrafts.length === 0) return;

    setCampaignBusy(true);
    pauseCampaignRef.current = false;
    setErr("");
    try {
      const items = sendableDrafts.map((l) => {
        const m = emails[l.id];
        return {
          recipientId: String(l.id),
          name: l.name || "",
          to: l.email,
          subject: m.subject,
          body: formatFullEmail(m),
          variables: {
            name: l.name || "",
            email: l.email || "",
            address: l.address || "",
          },
        };
      });

      const r = await fetch("/api/email/bulk", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({
          action: "create",
          name: fileName ? `Campaign: ${fileName}` : "LeadMail Campaign",
          items,
          batchSize: 5,
          autoProcess: true,
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) throw new Error(j.detail || "Could not start campaign.");
      if (j.usage) setUsage(j.usage);
      await runCampaignBatches(j);
    } catch (x) {
      setErr(x.message);
      pushToast(x.message, "error");
    } finally {
      setCampaignBusy(false);
    }
  }

  async function pauseBulkCampaign() {
    if (!activeCampaign) return;
    pauseCampaignRef.current = true;
    try {
      const r = await fetch("/api/email/bulk", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({ action: "pause", campaignId: activeCampaign.id }),
      });
      const j = await parseResponse(r);
      if (r.ok && j.campaign) {
        setActiveCampaign(j.campaign);
        pushToast("Campaign paused");
      }
    } catch {}
  }

  async function resumeBulkCampaign() {
    if (!activeCampaign) return;
    if (!authenticated || !gmailStatus?.connected) {
      const msg = "Connect your Gmail account before sending emails.";
      setErr(msg);
      pushToast(msg, "error");
      return;
    }
    setCampaignBusy(true);
    pauseCampaignRef.current = false;
    try {
      const r = await fetch("/api/email/bulk", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        credentials: "include",
        body: JSON.stringify({
          action: "resume",
          campaignId: activeCampaign.id,
          batchSize: 5,
        }),
      });
      const j = await parseResponse(r);
      if (!r.ok) throw new Error(j.detail || "Could not resume campaign.");
      if (j.usage) setUsage(j.usage);
      await runCampaignBatches(j);
    } catch (x) {
      setErr(x.message);
      pushToast(x.message, "error");
    } finally {
      setCampaignBusy(false);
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

  if (!sessionLoaded) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-[#0F172A]">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <SpinnerIcon size={18} />
          <span>Loading LeadMail…</span>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <>
        <LandingPage onSignIn={signInWithGoogle} onConnectGmail={connectGmail} />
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

  if (!user?.onboardingCompleted || activeTab === "onboarding") {
    return (
      <>
        <OnboardingFlow
          user={user}
          gmailStatus={gmailStatus}
          initialSettings={senderSettings}
          csrfToken={csrfToken}
          onConnectGmail={connectGmail}
          onLogout={handleLogout}
          onComplete={async () => {
            await refreshAccountState();
            setActiveTab("workspace");
            pushToast("Welcome to your LeadMail workspace!");
          }}
        />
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

        {activeTab === "workspace" && !isProfileComplete(senderSettings) && (
          <div className="warn-bar">
            <span>
              Complete your Sender Profile in Settings first so AI drafts match your own offer and signature.
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setActiveTab("settings")}
            >
              Open Settings
            </button>
          </div>
        )}

        {activeTab === "workspace" && !gmailStatus?.connected && (
          <div className="warn-bar">
            <span>
              {gmailStatus?.needsReconnect
                ? `Gmail authorization expired for ${gmailStatus.email || "your account"}. Reconnect Gmail in Settings before sending emails.`
                : "Connect your Gmail account before sending emails."}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setActiveTab("settings")}
            >
              {gmailStatus?.needsReconnect ? "Reconnect Gmail" : "Connect Gmail"}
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
            onVerifyGmail={verifyGmailConnection}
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

              <div className="footer-group">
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

                {sendableDrafts.length > 0 && !campaignBusy && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={startBulkCampaign}
                  >
                    Send drafted ({sendableDrafts.length})
                  </button>
                )}
              </div>
            </div>

            {activeCampaign && (
              <div className="campaign-bar">
                <div className="campaign-info tabular">
                  <strong>{activeCampaign.name}</strong>
                  <span>·</span>
                  <span>Status: {activeCampaign.status}</span>
                  <span>·</span>
                  <span>
                    {activeCampaign.sentCount}/{activeCampaign.totalCount} sent
                    {activeCampaign.failedCount > 0 ? `, ${activeCampaign.failedCount} failed` : ""}
                    {activeCampaign.skippedCount > 0 ? `, ${activeCampaign.skippedCount} skipped` : ""}
                  </span>
                </div>
                <div className="footer-group">
                  {campaignBusy ? (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={pauseBulkCampaign}
                    >
                      <SpinnerIcon size={13} />
                      Pause campaign
                    </button>
                  ) : activeCampaign.status === "paused" && activeCampaign.pendingCount > 0 ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={resumeBulkCampaign}
                    >
                      Resume ({activeCampaign.pendingCount} remaining)
                    </button>
                  ) : null}
                </div>
              </div>
            )}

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
