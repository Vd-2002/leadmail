"use client";
import { useState } from "react";
import { SpinnerIcon, UploadIcon } from "./Icons";

const SAMPLE_CSV = `Company Name,Address,Contact Email,Notes
Apex Dental Studio,Austin TX,hello@apexdentalstudio.com,Family & cosmetic dentistry
Greenleaf Roasters,Portland OR,orders@greenleafroasters.co,Specialty coffee roaster
Harbor Plumbing & Heating,Boston MA,service@harborplumbing.example,24/7 residential plumbing`;

export default function UploadHero({ onFileSelect, uploading }) {
  const [dragging, setDragging] = useState(false);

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

  return (
    <div className="import-wrap">
      <section className="import-card">
        <h1 className="import-title">Import a lead list</h1>
        <p className="import-sub">
          Upload an Excel or CSV file. MailCompass scans every cell for email addresses,
          checks each company online, and drafts tailored outreach emails.
        </p>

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
            id="mailcompass-file-input"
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
          <div className="dropzone-hint">Supports .xlsx, .xls, and .csv files</div>
          <span className="btn btn-secondary btn-sm">Select file</span>
        </div>

        <div className="import-footer">
          <span>Imported company data is automatically deleted 24 hours after import.</span>
          <button
            type="button"
            className="link-btn"
            onClick={loadSample}
            disabled={uploading}
          >
            Load sample CSV
          </button>
        </div>

        <div className="spec-row">
          <div className="spec-item">
            <h4>Email extraction</h4>
            <p>Scans every column automatically for valid contacts.</p>
          </div>
          <div className="spec-item">
            <h4>Company lookup</h4>
            <p>Reviews each prospect&apos;s website and web search presence.</p>
          </div>
          <div className="spec-item">
            <h4>Edit &amp; send</h4>
            <p>Adjust subject, body, or signature, then send via Gmail.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
