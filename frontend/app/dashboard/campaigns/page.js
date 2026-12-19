"use client";
import Link from "next/link";

const SAMPLE_CAMPAIGNS = [
  {
    name: "Q1 Web Redesign Leads",
    industry: "B2B Software & SaaS",
    leads: 48,
    status: "Ready",
  },
  {
    name: "US Digital Marketing Partnerships",
    industry: "Marketing Agencies",
    leads: 32,
    status: "Drafts Pending",
  },
];

export default function CampaignsPage() {
  return (
    <div className="w-full flex flex-col gap-6">
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-label text-label-sm uppercase tracking-wider text-light-primary">
              Outreach Organization
            </span>
            <h1 className="font-display text-headline-md text-light-on-surface m-0 mt-1">
              Campaigns
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-1">
              Organize imported lead lists by target industry, region, or service offer.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg no-underline"
          >
            New Import Campaign
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SAMPLE_CAMPAIGNS.map((c) => (
            <div
              key={c.name}
              className="p-5 rounded-lg bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-4"
            >
              <div>
                <h3 className="font-title text-title-md text-light-on-surface m-0">{c.name}</h3>
                <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-1">
                  {c.industry} · {c.leads} leads
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface">
                {c.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
