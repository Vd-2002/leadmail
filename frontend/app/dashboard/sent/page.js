"use client";
import Link from "next/link";
import { useDashboard } from "../DashboardContext";

export default function SentEmailsPage() {
  const { usage, gmailStatus } = useDashboard();

  return (
    <div className="w-full flex flex-col gap-6">
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-label text-label-sm uppercase tracking-wider text-light-primary">
              Outbox Activity
            </span>
            <h1 className="font-display text-headline-md text-light-on-surface m-0 mt-1">
              Sent Emails
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-1">
              Track reviewed outreach emails sent through your connected Gmail account.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg no-underline"
          >
            Go to Dashboard
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-lg bg-light-surface-container-low border border-light-outline-variant">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Sent Today
            </span>
            <p className="font-display text-headline-md text-light-on-surface m-0 mt-1 tabular-nums">
              {usage?.sentToday ?? 0}
            </p>
          </div>
          <div className="p-4 rounded-lg bg-light-surface-container-low border border-light-outline-variant">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Daily Cap
            </span>
            <p className="font-display text-headline-md text-light-on-surface m-0 mt-1 tabular-nums">
              {usage?.dailyLimit ?? 250}
            </p>
          </div>
          <div className="p-4 rounded-lg bg-light-surface-container-low border border-light-outline-variant">
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Sender Identity
            </span>
            <p className="font-mono text-mono-md text-light-on-surface m-0 mt-2 truncate">
              {gmailStatus?.email || "Not connected"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
