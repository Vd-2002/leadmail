"use client";
import { useState } from "react";
import { CheckIcon, MailIcon, SpinnerIcon, UploadIcon } from "./Icons";

const SAMPLE_CSV = `Company Name,Address,Contact Email,Notes
Apex Dental Studio,Austin TX,hello@apexdentalstudio.com,Family & cosmetic dentistry
Greenleaf Roasters,Portland OR,orders@greenleafroasters.co,Specialty coffee roaster
Harbor Plumbing & Heating,Boston MA,service@harborplumbing.example,24/7 residential plumbing`;

export default function UploadHero({
  onFileSelect,
  uploading,
  user,
  gmailStatus,
  usage,
  profileComplete = false,
  onOpenSettings,
  onConnectGmail,
}) {
  const [dragging, setDragging] = useState(false);
  const [infoTab, setInfoTab] = useState("columns");

  function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) onFileSelect(file);
  }

  function loadSample() {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv" });
    const file = new File([blob], "sample_leads.csv", { type: "text/csv" });
    onFileSelect(file);
  }

  function downloadSample() {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mailcompass_sample_leads.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const firstName = user?.name ? user.name.split(" ")[0] : "";
  const sentToday = usage?.sentToday ?? 0;
  const dailyLimit = usage?.dailyLimit ?? 250;

  return (
    <div className="w-full flex flex-col gap-5">
      {/* Top Welcome & Status Strip */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="font-label text-label-sm uppercase tracking-wider text-light-primary">
            Outreach Dashboard
          </span>
          <h1 className="font-display text-headline-md text-light-on-surface m-0 mt-0.5">
            Welcome{firstName ? `, ${firstName}` : ""} — Ready to import your leads
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-1">
            Upload your CSV or Excel file below to research companies, generate personalized drafts, and send via Gmail.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={downloadSample}
            disabled={uploading}
          >
            Download sample CSV
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={loadSample}
            disabled={uploading}
          >
            Try sample leads
          </button>
        </div>
      </div>

      {/* 4 Compact Interactive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Gmail Status
          </span>
          <div className="flex items-center gap-2 mt-1">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                background: gmailStatus?.connected ? "#15803D" : "#D97706",
              }}
            />
            <span className="font-title text-title-md text-light-on-surface truncate">
              {gmailStatus?.connected ? "Connected" : "Not Connected"}
            </span>
          </div>
          <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
            {gmailStatus?.email || "Click Connect Gmail"}
          </span>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            AI Sender Profile
          </span>
          <div className="flex items-center gap-1.5 mt-1">
            {profileComplete ? (
              <CheckIcon size={16} className="text-success" />
            ) : null}
            <span className="font-title text-title-md text-light-on-surface">
              {profileComplete ? "Configured" : "Setup Needed"}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-left font-label text-label-sm text-light-primary bg-transparent border-0 p-0 cursor-pointer"
          >
            {profileComplete ? "Edit profile →" : "Set up now →"}
          </button>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Daily Send Quota
          </span>
          <span className="font-display text-headline-sm text-light-on-surface tabular-nums mt-0.5">
            {sentToday} <span className="font-body text-body-sm text-light-on-surface-variant">/ {dailyLimit}</span>
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Emails sent today
          </span>
        </div>

        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Delivery Mode
          </span>
          <span className="font-title text-title-md text-light-on-surface mt-1">
            Human-Reviewed
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            1-by-1 safe Gmail send
          </span>
        </div>
      </div>

      {/* Main Interactive Import File Section */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-6 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface m-0">
              Import Lead List
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-0.5">
              Upload an Excel or CSV file. MailCompass scans every cell for email addresses, researches each company, and drafts tailored outreach.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={downloadSample}
              disabled={uploading}
            >
              Download sample CSV
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={loadSample}
              disabled={uploading}
            >
              Try sample leads
            </button>
          </div>
        </div>

        <div
          className={`dropzone${dragging ? " dragging" : ""}${uploading ? " uploading" : ""}`}
          onDragEnter={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragging(false);
          }}
          onDrop={handleDrop}
        >
          <input
            id="leadmail-file-input"
            type="file"
            className="dropzone-file-input"
            accept=".xlsx,.xls,.csv"
            disabled={uploading}
            aria-label="Select spreadsheet file"
            onClick={(e) => {
              e.currentTarget.value = "";
            }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFileSelect(f);
            }}
          />
          <div className="dropzone-icon">
            {uploading ? <SpinnerIcon size={18} /> : <UploadIcon size={18} />}
          </div>
          <div className="dropzone-heading">
            {uploading ? "Reading spreadsheet…" : "Drop a spreadsheet here, or click to browse"}
          </div>
          <div className="dropzone-hint">Supports .xlsx, .xls, and .csv files · Any column order</div>
          <span className="btn btn-secondary btn-sm">Select file</span>
        </div>

        {/* Interactive Guide Tabs inside the Import Card (zero extra page navigation) */}
        <div className="border-t border-light-outline-variant pt-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "columns", label: "Supported Columns" },
              { id: "research", label: "AI Research" },
              { id: "sending", label: "Gmail Sending" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setInfoTab(t.id)}
                className={
                  infoTab === t.id
                    ? "px-3 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm border-0 cursor-pointer"
                    : "px-3 py-1 rounded-full bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant font-label text-label-sm cursor-pointer"
                }
              >
                {t.label}
              </button>
            ))}
          </div>

          {infoTab === "columns" && (
            <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant">
              <strong className="text-light-on-surface">Any column order works:</strong> MailCompass automatically detects email addresses and maps{" "}
              <code className="font-mono text-mono-sm">Company Name</code>,{" "}
              <code className="font-mono text-mono-sm">Address</code>,{" "}
              <code className="font-mono text-mono-sm">Contact Email</code>, and{" "}
              <code className="font-mono text-mono-sm">Notes</code>.
            </div>
          )}
          {infoTab === "research" && (
            <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant">
              <strong className="text-light-on-surface">Grounded Company Lookup:</strong> Reviews each prospect&apos;s public website and search presence, caches the brief per company, and matches it to your configured services.
            </div>
          )}
          {infoTab === "sending" && (
            <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant">
              <strong className="text-light-on-surface">Safe Direct Delivery:</strong> Edit any draft before sending. Built-in duplicate prevention, daily rate limits, and unsubscribe suppression protect your Gmail reputation.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
