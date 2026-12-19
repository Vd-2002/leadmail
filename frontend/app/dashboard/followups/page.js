"use client";

const SAMPLE_SEQUENCES = [
  {
    name: "Day 4 · Gentle Value Bump",
    desc: "Short 2-sentence follow-up referencing the original company insight.",
    status: "Phase 2 Preview",
  },
  {
    name: "Day 8 · Case Study / Portfolio Note",
    desc: "Shares a relevant project link without pushy language.",
    status: "Phase 2 Preview",
  },
  {
    name: "Day 14 · Polite Breakup Email",
    desc: "Closes the loop respectfully and leaves the door open.",
    status: "Phase 2 Preview",
  },
];

export default function FollowupsPage() {
  return (
    <div className="w-full flex flex-col gap-6">
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-label text-label-sm uppercase tracking-wider text-light-primary">
              Phase 2 Roadmap
            </span>
            <h1 className="font-display text-headline-md text-light-on-surface m-0 mt-1">
              Follow-up Emails
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-1">
              Prepare Day 4 / Day 8 / Day 14 follow-up sequences for prospects who haven&apos;t replied.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm">
            Coming Soon
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {SAMPLE_SEQUENCES.map((seq) => (
            <div
              key={seq.name}
              className="p-5 rounded-lg bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2"
            >
              <span className="font-label text-label-sm text-light-primary">{seq.status}</span>
              <h3 className="font-title text-title-md text-light-on-surface m-0">{seq.name}</h3>
              <p className="font-body text-body-sm text-light-on-surface-variant m-0">{seq.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
