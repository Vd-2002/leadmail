"use client";
import { useState } from "react";
import { useDashboard } from "../DashboardContext";

export default function GmailConnectionPage() {
  const { gmailStatus, usage, connectGmail, disconnectGmail, refreshAccountState } =
    useDashboard();
  const [verifying, setVerifying] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [message, setMessage] = useState("");

  async function handleVerify() {
    setVerifying(true);
    setMessage("");
    try {
      const r = await fetch("/api/email/connection", { credentials: "include" });
      const j = await r.json().catch(() => ({}));
      setMessage(
        j.connected
          ? `Gmail connection verified for ${j.email}.`
          : "Gmail is currently disconnected."
      );
      await refreshAccountState();
    } finally {
      setVerifying(false);
    }
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    setMessage("");
    try {
      await disconnectGmail();
      setMessage("Gmail account disconnected.");
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="w-full flex flex-col gap-6">
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-6 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-light-outline-variant">
          <div>
            <span className="font-label text-label-sm uppercase tracking-wider text-light-primary">
              Email Delivery Integration
            </span>
            <h1 className="font-display text-headline-md text-light-on-surface m-0 mt-1">
              Gmail Connection
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-1">
              Authorize MailCompass via Google OAuth 2.0 to send reviewed outreach emails directly from your Gmail account.
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-full font-label text-label-sm shrink-0 ${
              gmailStatus?.connected
                ? "bg-success-container text-on-success-container"
                : "bg-warning-container text-on-warning-container"
            }`}
          >
            {gmailStatus?.connected ? "Connected" : "Disconnected"}
          </span>
        </div>

        {message && (
          <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface">
            {message}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-lg bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Connected Account
            </span>
            <span className="font-mono text-mono-md text-light-on-surface">
              {gmailStatus?.email || "No Gmail account linked yet"}
            </span>
          </div>
          <div className="p-4 rounded-lg bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Daily Send Usage
            </span>
            <span className="font-display text-headline-sm text-light-on-surface tabular-nums">
              {usage?.sentToday ?? 0} / {usage?.dailyLimit ?? 250} emails today
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {!gmailStatus?.connected ? (
            <button
              type="button"
              onClick={connectGmail}
              className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change border-0 cursor-pointer"
            >
              Connect Gmail Account
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleVerify}
                disabled={verifying}
                className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low cursor-pointer"
              >
                {verifying ? "Verifying..." : "Verify Connection"}
              </button>
              <button
                type="button"
                onClick={connectGmail}
                className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low cursor-pointer"
              >
                Switch Gmail Account
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={disconnecting}
                className="px-4 py-2 rounded bg-light-error-container text-light-on-error-container font-label text-label-lg border-0 cursor-pointer"
              >
                {disconnecting ? "Disconnecting..." : "Disconnect Gmail"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
