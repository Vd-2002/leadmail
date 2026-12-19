"use client";
import { useState } from "react";
import { CheckIcon, LogoMark, MailIcon, SpinnerIcon } from "./Icons";
import { NICHE_OPTIONS, TONE_OPTIONS, normalizeProfile } from "../../lib/profile";

export default function OnboardingFlow({
  user,
  gmailStatus,
  initialSettings,
  csrfToken,
  onConnectGmail,
  onComplete,
  onLogout,
}) {
  const norm = normalizeProfile(initialSettings || {});
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    ...norm,
    sender_name: norm.sender_name || user?.name || "",
    sender_email: norm.sender_email || user?.email || "",
  });

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleFinish(skipProfile = false) {
    setSaving(true);
    setError("");
    try {
      const payload = skipProfile ? {} : { profile: form };
      const res = await fetch("/api/auth/onboarding", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken || "",
        },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Could not complete onboarding.");
      }
      await onComplete(skipProfile ? null : form);
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="max-w-4xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/media/mailcompass-logo.png"
              alt="MailCompass"
              className="h-7 w-auto object-contain"
            />
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2563EB] border border-blue-200">
              First-Time Setup
            </span>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="text-slate-500 hidden sm:inline">
              Signed in as <strong className="text-[#0F172A]">{user?.email}</strong>
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="text-slate-600 hover:text-[#0F172A] font-medium"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-6 py-10">
        {/* Progress Steps */}
        <div className="flex items-center justify-between mb-8">
          {[
            { num: 1, label: "AI Profile" },
            { num: 2, label: "Connect Gmail" },
            { num: 3, label: "Ready" },
          ].map((s, idx) => (
            <div key={s.num} className="flex items-center flex-1 last:flex-none">
              <div className="flex items-center gap-2">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold border ${
                    step > s.num
                      ? "bg-[#2563EB] border-[#2563EB] text-white"
                      : step === s.num
                        ? "bg-blue-50 border-[#2563EB] text-[#2563EB]"
                        : "bg-white border-[#E2E8F0] text-slate-400"
                  }`}
                >
                  {step > s.num ? <CheckIcon className="w-4 h-4" /> : s.num}
                </div>
                <span
                  className={`text-sm font-medium ${
                    step >= s.num ? "text-[#0F172A]" : "text-slate-400"
                  }`}
                >
                  {s.label}
                </span>
              </div>
              {idx < 2 && (
                <div
                  className={`flex-1 h-px mx-4 ${
                    step > s.num ? "bg-[#2563EB]" : "bg-[#E2E8F0]"
                  }`}
                />
              )}
            </div>
          ))}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 shadow-sm">
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">
                  Welcome to MailCompass{user?.name ? `, ${user.name.split(" ")[0]}` : ""}!
                </h1>
                <p className="text-slate-600 text-sm mt-1">
                  Tell MailCompass about your business once so AI can match your services to each prospect.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Your Name
                  </label>
                  <input
                    type="text"
                    value={form.sender_name || ""}
                    onChange={(e) => updateField("sender_name", e.target.value)}
                    placeholder="e.g. Alex Morgan"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Company / Brand Name
                  </label>
                  <input
                    type="text"
                    value={form.company_name || ""}
                    onChange={(e) => updateField("company_name", e.target.value)}
                    placeholder="e.g. Acme Studio"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Primary Niche / Industry
                  </label>
                  <select
                    value={form.niche || ""}
                    onChange={(e) => updateField("niche", e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-sm bg-white focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="">Select your niche...</option>
                    {NICHE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Preferred Email Tone
                  </label>
                  <select
                    value={form.tone || "Professional"}
                    onChange={(e) => updateField("tone", e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-sm bg-white focus:outline-none focus:border-[#2563EB]"
                  >
                    {TONE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  What Services Do You Offer?
                </label>
                <textarea
                  rows={3}
                  value={form.offer_description || ""}
                  onChange={(e) => updateField("offer_description", e.target.value)}
                  placeholder="e.g. Custom web development, e-commerce platforms, CRM/ERP systems, and AI workflow automation for growing businesses."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Target Audience / Ideal Customer
                </label>
                <input
                  type="text"
                  value={form.target_audience || ""}
                  onChange={(e) => updateField("target_audience", e.target.value)}
                  placeholder="e.g. Real estate agencies, SaaS founders, local service businesses"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-sm focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="pt-3 flex items-center justify-between border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => handleFinish(true)}
                  disabled={saving}
                  className="text-sm font-medium text-slate-500 hover:text-[#0F172A]"
                >
                  Skip setup for now
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-5 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-blue-700 transition"
                >
                  Continue to Gmail Setup
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">
                  Connect Your Gmail Account
                </h2>
                <p className="text-slate-600 text-sm mt-1">
                  Send reviewed outreach emails directly from your own Gmail identity. You always review before sending.
                </p>
              </div>

              <div className="p-5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB]">
                    <MailIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[#0F172A]">
                      {gmailStatus?.connected
                        ? `Connected: ${gmailStatus.email}`
                        : "Gmail Not Connected"}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {gmailStatus?.connected
                        ? "Ready to send reviewed outreach emails."
                        : "Optional now — you can also connect later in Settings."}
                    </div>
                  </div>
                </div>
                {gmailStatus?.connected ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckIcon className="w-3.5 h-3.5" /> Connected
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onConnectGmail}
                    className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-blue-700 transition whitespace-nowrap"
                  >
                    Connect Gmail
                  </button>
                )}
              </div>

              <div className="pt-3 flex items-center justify-between border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 rounded-xl border border-[#E2E8F0] text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Back
                </button>
                <div className="flex items-center gap-3">
                  {!gmailStatus?.connected && (
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="text-sm font-medium text-slate-500 hover:text-[#0F172A]"
                    >
                      Skip for now
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="px-5 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-blue-700 transition"
                  >
                    Continue
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6 text-center py-4">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 text-[#2563EB] flex items-center justify-center mx-auto">
                <CheckIcon className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-2xl font-bold tracking-tight">
                  Your MailCompass Workspace is Ready
                </h2>
                <p className="text-slate-600 text-sm mt-2 max-w-md mx-auto">
                  Upload your CSV or Excel lead list, let AI research each company, and generate personalized outreach drafts in seconds.
                </p>
              </div>
              <div className="pt-2 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2.5 rounded-xl border border-[#E2E8F0] text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleFinish(false)}
                  className="px-6 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-blue-700 transition inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {saving && <SpinnerIcon className="w-4 h-4 animate-spin" />}
                  {saving ? "Saving..." : "Enter Workspace"}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
