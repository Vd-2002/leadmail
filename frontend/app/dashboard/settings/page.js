"use client";
import { useRouter } from "next/navigation";
import SettingsTab from "../../components/SettingsTab";
import { useDashboard } from "../DashboardContext";

export default function DashboardSettingsPage() {
  const router = useRouter();
  const {
    user,
    csrfToken,
    gmailStatus,
    usage,
    suppressed,
    senderSettings,
    setSenderSettings,
    refreshAccountState,
    handleLogout,
    connectGmail,
    disconnectGmail,
  } = useDashboard();

  function authHeaders(extra = {}) {
    return {
      ...extra,
      ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
    };
  }

  async function saveSettings(profilePayload) {
    const r = await fetch("/api/settings", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      credentials: "include",
      body: JSON.stringify(profilePayload),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      return { ok: false, message: j.detail || "Could not save profile." };
    }
    setSenderSettings(j);
    return { ok: true, saved: j };
  }

  async function cleanupLegacy() {
    const r = await fetch("/api/settings?mode=legacy", {
      method: "DELETE",
      headers: authHeaders(),
      credentials: "include",
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setSenderSettings(j);
    return r.ok;
  }

  async function resetAll() {
    const r = await fetch("/api/settings?mode=all", {
      method: "DELETE",
      headers: authHeaders(),
      credentials: "include",
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setSenderSettings(j);
    return r.ok;
  }

  async function mergeSuppressions(emails) {
    for (const email of emails) {
      await addSuppression(email);
    }
    await refreshAccountState();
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

  async function handleDeleteAccount() {
    const r = await fetch("/api/auth/account", {
      method: "DELETE",
      headers: authHeaders(),
      credentials: "include",
    });
    if (r.ok) {
      window.location.assign("/landing");
    }
  }

  return (
    <div className="w-full">
      <SettingsTab
        authenticated={true}
        user={user}
        settings={senderSettings}
        gmailStatus={gmailStatus}
        usage={usage}
        suppressed={suppressed}
        onConnectGmail={connectGmail}
        onDisconnectGmail={disconnectGmail}
        onVerifyGmail={refreshAccountState}
        onLogout={handleLogout}
        onDeleteAccount={handleDeleteAccount}
        onSave={saveSettings}
        onCleanupLegacy={cleanupLegacy}
        onResetAll={resetAll}
        onMergeSuppressions={mergeSuppressions}
        onAddSuppression={addSuppression}
        onRemoveSuppression={removeSuppression}
        onBackToWorkspace={() => router.push("/dashboard")}
        hideGmailSection={true}
        fullWidth={true}
        csrfToken={csrfToken}
      />
    </div>
  );
}
