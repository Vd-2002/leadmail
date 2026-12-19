"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import GoogleOneTap from "./GoogleOneTap";

const LOOP_MESSAGES = [
  "Step 2 · Read northbridge.co.uk and noted a custom software pitch angle — ready for your review.",
  "Step 3 · Jordan switched tone to Friendly and shortened the opener to 2 sentences.",
  "Step 4 · Approved and queued for single-click Gmail delivery with duplicate protection.",
];

const HERO_BADGES = [
  "Research Brief · northbridge.co.uk",
  "Tone Check · Matching your voice",
  "Human Check · Ready for Gmail",
];

const LEADS = {
  northbridge: {
    company: "Northbridge Software Ltd · UK",
    source: "northbridge.co.uk · Cached",
    summary:
      "Builds custom B2B software for mid-sized UK firms. Opportunity hypothesis: clearer product landing flow and automated lead capture.",
    signals: ["Focus: Custom B2B Software", "Angle: Landing Flow + Lead Capture"],
    to: "To: alex@northbridge.co.uk",
    subject: "Subject: Website conversion idea for Northbridge Software",
    tones: {
      professional: [
        "Hi Alex,",
        "I came across Northbridge Software while researching custom B2B software teams in the UK. Your engineering work stands out, though your current landing flow hides your clearest inquiry paths.",
        "At Studio North, we help software teams build conversion-focused websites and clean lead workflows. Open to a brief chat next week?",
        "Best regards, Jordan · Studio North (studionorth.co)",
      ],
      friendly: [
        "Hey Alex,",
        "Loved seeing the B2B software work Northbridge is doing in the UK! While browsing your site, I noticed two quick wins that could turn more visitors into inbound calls.",
        "I run Studio North—we help tech teams with thoughtful web design and workflow automation. Happy to share a couple of notes if you're open!",
        "Cheers, Jordan · Studio North (studionorth.co)",
      ],
      direct: [
        "Hi Alex,",
        "Reviewed Northbridge Software's site—strong B2B engineering portfolio, but your main service pages lack a direct lead-capture flow.",
        "Studio North builds conversion-focused sites for software firms. Worth a 10-minute chat Thursday?",
        "Jordan Patel · Studio North (studionorth.co)",
      ],
    },
  },
  apex: {
    company: "Apex Digital Agency · US",
    source: "apexdigital.io · Cached",
    summary:
      "Runs paid media retainers for e-commerce brands; no dedicated custom web development arm listed on their site.",
    signals: ["Focus: Paid Media Retainers", "Angle: White-Label Web Partner"],
    to: "To: maya@apexdigital.io",
    subject: "Subject: White-label web partner for Apex Digital",
    tones: {
      professional: [
        "Hi Maya,",
        "I noticed Apex Digital focuses heavily on paid acquisition for US e-commerce brands without an in-house custom web build team listed.",
        "At Studio North, we partner with marketing agencies to deliver fast, high-converting client websites. Open to exploring a partnership?",
        "Best regards, Jordan · Studio North (studionorth.co)",
      ],
      friendly: [
        "Hi Maya,",
        "Loved your recent e-commerce case studies at Apex Digital! Since you focus on paid growth, I wondered if your clients ever need custom landing pages built fast.",
        "We help agencies at Studio North with reliable web delivery. Happy to send over a few recent builds!",
        "Best, Jordan · Studio North (studionorth.co)",
      ],
      direct: [
        "Hi Maya,",
        "Apex Digital drives strong ad traffic for e-commerce brands, and custom landing pages could lift client ROAS further.",
        "Studio North provides white-label website design and dev for agencies. Open to a quick intro call this week?",
        "Jordan Patel · Studio North (studionorth.co)",
      ],
    },
  },
  kestrel: {
    company: "Kestrel Logistics Tech · AU",
    source: "kestreltech.com.au · Cached",
    summary:
      "Offers fleet scheduling software for regional carriers; onboarding currently relies on manual demo requests.",
    signals: ["Focus: Fleet Scheduling SaaS", "Angle: Automated Demo Onboarding"],
    to: "To: liam@kestreltech.com.au",
    subject: "Subject: Streamlining inbound demos at Kestrel",
    tones: {
      professional: [
        "Hi Liam,",
        "While reviewing Kestrel Logistics Tech's site, I saw your fleet scheduling platform relies on manual demo forms for carrier onboarding.",
        "At Studio North, we build custom web interfaces and lead workflows for B2B SaaS teams. Would you be open to a quick conversation?",
        "Best regards, Jordan · Studio North (studionorth.co)",
      ],
      friendly: [
        "Hey Liam,",
        "Great to see what Kestrel is building for regional carriers in Australia! Noticed your demo request flow is still manual—there's a neat automation angle there.",
        "At Studio North we design web apps and clean workflows for growing SaaS teams. Keen to swap notes?",
        "Cheers, Jordan · Studio North (studionorth.co)",
      ],
      direct: [
        "Hi Liam,",
        "Kestrel's fleet platform is clear, but manual demo scheduling slows down carrier sign-ups.",
        "Studio North builds custom web portals and lead automation. Open to a 10-minute chat?",
        "Jordan Patel · Studio North (studionorth.co)",
      ],
    },
  },
};

export default function LandingPage({ onSignIn }) {
  const [loopIdx, setLoopIdx] = useState(0);
  const [currentLead, setCurrentLead] = useState("northbridge");
  const [currentTone, setCurrentTone] = useState("professional");
  const [isShortened, setIsShortened] = useState(false);
  const [isUpdatingDraft, setIsUpdatingDraft] = useState(false);
  const [demoSent, setDemoSent] = useState(false);
  const [activePipeTab, setActivePipeTab] = useState(1);

  useEffect(() => {
    const timer = setInterval(() => {
      setLoopIdx((prev) => (prev + 1) % LOOP_MESSAGES.length);
    }, 4800);
    return () => clearInterval(timer);
  }, []);

  const leadData = LEADS[currentLead];
  const rawLines = leadData.tones[currentTone];
  const displayedLines = isShortened
    ? [rawLines[0], rawLines[2], rawLines[3]]
    : rawLines;

  function triggerDraftUpdate(cb) {
    setIsUpdatingDraft(true);
    setTimeout(() => {
      cb();
      setIsUpdatingDraft(false);
    }, 220);
  }

  function handleLeadChange(leadKey) {
    triggerDraftUpdate(() => {
      setCurrentLead(leadKey);
      setIsShortened(false);
    });
  }

  function handleToneChange(tone) {
    triggerDraftUpdate(() => {
      setCurrentTone(tone);
      setIsShortened(false);
    });
  }

  function handleShorten() {
    triggerDraftUpdate(() => {
      setIsShortened((prev) => !prev);
    });
  }

  function handleRewriteTone() {
    const order = ["professional", "friendly", "direct"];
    const nextIdx = (order.indexOf(currentTone) + 1) % order.length;
    triggerDraftUpdate(() => {
      setCurrentTone(order[nextIdx]);
      setIsShortened(false);
    });
  }

  function handleDemoSend() {
    setDemoSent(true);
    setTimeout(() => setDemoSent(false), 2000);
  }

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body antialiased selection:bg-light-tertiary-container selection:text-light-on-tertiary-container">
      <GoogleOneTap />
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 bg-light-surface-container-lowest border-b border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin h-16 flex items-center justify-between gap-gutter-lg">
          <a
            href="#top"
            className="flex items-center gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
          >
            <img
              src="/media/mailcompass-logo.png"
              alt="MailCompass"
              className="h-9 w-auto object-contain"
            />
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-gutter-lg">
            <a
              href="#top"
              className="font-label text-label-lg text-light-on-surface hover:text-light-primary transition-colors duration-state-change no-underline"
            >
              Home
            </a>
            <a
              href="#human-ai"
              className="font-label text-label-lg text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change no-underline"
            >
              Studio
            </a>
            <a
              href="#workflow"
              className="font-label text-label-lg text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change no-underline"
            >
              Workflow
            </a>
            <a
              href="#highlights"
              className="font-label text-label-lg text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change no-underline"
            >
              Why Us
            </a>
            <a
              href="#pricing"
              className="font-label text-label-lg text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change no-underline"
            >
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-gutter-sm">
            <Link
              href="/login"
              className="hidden sm:inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary no-underline"
            >
              <span>Sign In</span>
            </Link>

            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 border-0 cursor-pointer"
            >
              <span>Get Started</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section: Editorial Craft + Dotted Architectural Pattern */}
        <section className="py-section-sm md:py-section-lg border-b border-light-outline-variant bg-pattern-dots">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
            {/* Left Column: Human-First Value Prop */}
            <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <span
                  role="status"
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm"
                >
                  <span className="w-2 h-2 rounded-full bg-light-primary anim-pulse-dot" aria-hidden="true" />
                  <span>Built for Personal Outreach · Gmail Native</span>
                </span>
              </div>

              <h1 className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface text-balance m-0">
                Cold emails that read like you actually wrote them.
              </h1>

              <p className="font-body text-body-lg text-light-on-surface-variant max-w-prose text-pretty m-0">
                MailCompass reads each prospect&apos;s public website, prepares a tailored first draft around your real services, and waits for your personal review before sending from Gmail.
              </p>

              <div className="flex flex-wrap items-center gap-gutter-md">
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded bg-light-primary text-light-on-primary font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 border-0 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    login
                  </span>
                  <span>Continue with Google</span>
                </button>

                <a
                  href="#workbench"
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg transition-colors duration-state-change hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary no-underline"
                >
                  <span>Try Live Composer</span>
                  <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                    arrow_forward
                  </span>
                </a>
              </div>

              <div className="pt-gutter-md border-t border-light-outline-variant grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <div className="flex items-start gap-gutter-sm">
                  <span className="material-symbols-outlined text-[20px] text-light-primary mt-0.5" aria-hidden="true">
                    edit_note
                  </span>
                  <div>
                    <p className="font-title text-title-md text-light-on-surface m-0">Human-reviewed</p>
                    <p className="font-body text-body-sm text-light-on-surface-variant m-0">Never auto-sends.</p>
                  </div>
                </div>
                <div className="flex items-start gap-gutter-sm">
                  <span className="material-symbols-outlined text-[20px] text-light-primary mt-0.5" aria-hidden="true">
                    verified_user
                  </span>
                  <div>
                    <p className="font-title text-title-md text-light-on-surface m-0">100% grounded</p>
                    <p className="font-body text-body-sm text-light-on-surface-variant m-0">Zero invented claims.</p>
                  </div>
                </div>
                <div className="flex items-start gap-gutter-sm">
                  <span className="material-symbols-outlined text-[20px] text-light-primary mt-0.5" aria-hidden="true">
                    mail_lock
                  </span>
                  <div>
                    <p className="font-title text-title-md text-light-on-surface m-0">Your Gmail</p>
                    <p className="font-body text-body-sm text-light-on-surface-variant m-0">Direct OAuth sending.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Framed Editorial Showcase + Animated Review Loop */}
            <div className="lg:col-span-6 flex flex-col gap-gutter-md">
              <div className="relative rounded-xl overflow-hidden border border-light-outline-variant bg-light-surface-container-lowest p-gutter-sm">
                <div className="relative rounded-lg overflow-hidden">
                  <img
                    src="https://lh3.googleusercontent.com/aida/ALJJyrBYCwhIqh1pTSP_5ZCPealsfz0G4UQpWBjbDD_2FmIvMbN8HRTev5s9l_goGDZH-7ZBllGJQzT8kGF4ULH3rzXU-ZEm_SdBbkGI29V-ajiCJjEorPgUbCUxVbEndvfbQi8pDBvGvQR819UG8DDDd-gtJMdpxdmBbQ860adRhw0YrkarLLijMogK5V11KdpoXB_VH0BklwHPEVlDz-4Yh2YMe8ezuSlPIeM0WwDOHmmrOisVTxqv-cM"
                    alt="Founder reviewing personalized outreach notes beside a laptop at a sunlit desk"
                    className="w-full h-80 object-cover block"
                  />
                  {/* Crisp Editorial Status Pill */}
                  <div className="absolute top-3 left-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant">
                    <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
                    <span className="font-mono text-mono-sm text-light-on-surface">
                      {HERO_BADGES[loopIdx]}
                    </span>
                  </div>
                  <div className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-navy text-light-on-primary font-label text-label-sm">
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                      fact_check
                    </span>
                    <span>Awaiting Your Approval</span>
                  </div>
                </div>

                {/* Animated Live Motion Card */}
                <div className="p-gutter-md bg-light-surface-container-lowest flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <div className="flex items-center gap-gutter-sm">
                      <span className="w-2.5 h-2.5 rounded-full bg-light-primary anim-pulse-dot" aria-hidden="true" />
                      <span className="font-label text-label-md text-light-on-surface">
                        Outreach Review Queue
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-mono text-mono-sm">
                      1-by-1 Sending
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-light-surface-container overflow-hidden">
                    <div className="h-full bg-light-primary rounded-full anim-progress-sweep" />
                  </div>

                  <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-xs">
                    <p
                      key={loopIdx}
                      className="font-body text-body-sm text-light-on-surface anim-slide-loop m-0"
                    >
                      {LOOP_MESSAGES[loopIdx]}
                    </p>
                    <div className="flex flex-wrap items-center gap-gutter-xs pt-1">
                      <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm text-light-on-surface-variant">
                        Industry: B2B Software
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-mono text-mono-sm text-light-on-surface-variant">
                        Angle: Inquiry Flow
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-success-container font-mono text-mono-sm text-on-success-container">
                        Source: Verified URL
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Research & Draft Studio (Photo + Interactive Live Workbench) */}
        <section id="human-ai" className="py-section-lg bg-light-surface-container-low border-b border-light-outline-variant">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
            {/* Left: Editorial Craft Photo + Explanation */}
            <div className="lg:col-span-5 flex flex-col gap-gutter-md">
              <div className="rounded-xl overflow-hidden border border-light-outline-variant bg-light-surface-container-lowest p-gutter-xs">
                <img
                  src="https://lh3.googleusercontent.com/aida/ALJJyrDEjEK4OQGj2v3Kkn1lErM9qdw1gvZGppGJC2cMY0Po1QTVRG5-r7U3-MvB5DAJg-yf_SpOo6hDuFEkEZtihteeSjpET2HSr3Y3TMCT3wM5IiOmyn-A4s6xEECwyJL0qaqdP59iKeS6pzTkHfTLvWecvcE6C9LQW2viIj-_ImW-lqDKhgj-WAJQ0-448pZ2GAfMme8iKFdQt6uRmTTMeBAthU-xFThSXKp-8HNvuo5x1ne_bXuLCPSCIOZkOTE1"
                  alt="Editorial overhead view of handwritten notes, pen, and tablet showing a researched company profile"
                  className="w-full h-64 object-cover rounded-lg block"
                />
              </div>

              <span className="font-label text-label-sm uppercase tracking-wider text-light-primary">
                Research &amp; Draft Studio
              </span>
              <h2 className="font-headline text-headline-lg text-light-on-surface text-balance m-0">
                Why thoughtful outreach gets replies when bulk blasts fail
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty m-0">
                Prospects spot automated spam in two seconds. MailCompass pairs public website notes with your actual experience, lets you adjust the tone or rewrite any line, and sends one reviewed email at a time from your Gmail.
              </p>
            </div>

            {/* Right: Interactive Workbench */}
            <div id="workbench" className="lg:col-span-7 flex flex-col gap-gutter-md">
              <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-md">
                {/* Lead Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-md text-light-on-surface-variant">
                    Inspect a sample lead:
                  </span>
                  <div className="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Sample leads">
                    {[
                      { id: "northbridge", label: "Northbridge Software" },
                      { id: "apex", label: "Apex Digital" },
                      { id: "kestrel", label: "Kestrel Logistics" },
                    ].map((item) => {
                      const active = currentLead === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleLeadChange(item.id)}
                          className={
                            active
                              ? "px-3 py-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-md transition-colors duration-state-change border-0 cursor-pointer"
                              : "px-3 py-1.5 rounded-full bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant font-label text-label-md hover:text-light-on-surface transition-colors duration-state-change cursor-pointer"
                          }
                        >
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Company Research Brief Box */}
                <div className="p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant border-l-4 border-l-light-primary flex flex-col gap-gutter-sm">
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <div className="flex items-center gap-gutter-sm">
                      <span className="material-symbols-outlined text-[20px] text-light-primary" aria-hidden="true">
                        travel_explore
                      </span>
                      <h3 className="font-title text-title-md text-light-on-surface m-0">
                        {leadData.company}
                      </h3>
                    </div>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">
                      {leadData.source}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant m-0">
                    {leadData.summary}
                  </p>
                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant font-mono text-mono-sm">
                      {leadData.signals[0]}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-mono text-mono-sm">
                      {leadData.signals[1]}
                    </span>
                  </div>
                </div>

                {/* Human-Reviewed Email Composer */}
                <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-md">
                  <header className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant">
                    <div className="flex items-center gap-gutter-sm">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        {leadData.to}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                        <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                          edit_note
                        </span>
                        <span>{isUpdatingDraft ? "Updating..." : "Draft Ready"}</span>
                      </span>
                    </div>
                    <div
                      className="flex items-center gap-1 p-1 rounded bg-light-surface-container border border-light-outline-variant"
                      role="tablist"
                      aria-label="Email tone"
                    >
                      {[
                        { id: "professional", label: "Professional" },
                        { id: "friendly", label: "Friendly" },
                        { id: "direct", label: "Direct" },
                      ].map((t) => {
                        const active = currentTone === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => handleToneChange(t.id)}
                            className={
                              active
                                ? "px-2.5 py-1 rounded-sm bg-light-surface-container-lowest text-light-on-surface font-label text-label-sm border-0 cursor-pointer"
                                : "px-2.5 py-1 rounded-sm bg-transparent text-light-on-surface-variant font-label text-label-sm hover:text-light-on-surface border-0 cursor-pointer"
                            }
                          >
                            <span>{t.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </header>

                  <div className="flex flex-col gap-gutter-sm">
                    <p className="font-title text-title-md text-light-on-surface m-0">
                      {leadData.subject}
                    </p>
                    <div
                      style={{ opacity: isUpdatingDraft ? 0.55 : 1 }}
                      className="p-gutter-md rounded bg-light-surface-container-low font-body text-body-sm text-light-on-surface space-y-2 transition-opacity duration-state-change"
                    >
                      {displayedLines.map((line, idx) => (
                        <p
                          key={idx}
                          className={
                            idx === displayedLines.length - 1
                              ? "text-light-on-surface-variant m-0"
                              : "m-0"
                          }
                        >
                          {line}
                        </p>
                      ))}
                    </div>
                  </div>

                  <footer className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                    <div className="flex items-center gap-gutter-xs">
                      <button
                        type="button"
                        onClick={handleShorten}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant font-label text-label-sm hover:text-light-on-surface transition-colors duration-state-change cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          short_text
                        </span>
                        <span>Shorten</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRewriteTone}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant font-label text-label-sm hover:text-light-on-surface transition-colors duration-state-change cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px] text-light-primary" aria-hidden="true">
                          refresh
                        </span>
                        <span>Rewrite Tone</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleDemoSend}
                      className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change border-0 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        send
                      </span>
                      <span>{demoSent ? "Sent via Gmail" : "Approve & Send via Gmail"}</span>
                    </button>
                  </footer>
                </article>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: 4-Step Workflow Tabs with Architectural Grid Pattern */}
        <section id="workflow" className="py-section-lg border-b border-light-outline-variant bg-pattern-grid">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin">
            <div className="max-w-2xl mb-gutter-xl">
              <span className="font-label text-label-sm uppercase tracking-wider text-light-primary">
                How It Works
              </span>
              <h2 className="font-display text-display-md-mobile md:text-display-md text-light-on-surface mt-1 mb-gutter-sm text-balance">
                One focused workflow from CSV to Gmail
              </h2>
              <p className="font-body text-body-lg text-light-on-surface-variant text-pretty m-0">
                Every step is transparent, cached to save credits, and designed for your personal review.
              </p>
            </div>

            <div className="w-full">
              <div role="tablist" aria-label="MailCompass 4-step workflow" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
                {[
                  { id: 1, icon: "upload_file", label: "1. Import CSV / Excel" },
                  { id: 2, icon: "travel_explore", label: "2. Company Research" },
                  { id: 3, icon: "edit_note", label: "3. Human Review" },
                  { id: 4, icon: "send", label: "4. Gmail Delivery" },
                ].map((tab) => {
                  const active = activePipeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActivePipeTab(tab.id)}
                      className={
                        active
                          ? "flex items-center justify-center gap-gutter-sm px-gutter-md py-3 rounded bg-light-primary text-light-on-primary font-label text-label-lg transition-colors duration-state-change border-0 cursor-pointer"
                          : "flex items-center justify-center gap-gutter-sm px-gutter-md py-3 rounded bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change cursor-pointer"
                      }
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {tab.icon}
                      </span>
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {activePipeTab === 1 && (
                <div
                  role="tabpanel"
                  className="mt-gutter-md p-gutter-lg rounded-xl bg-light-surface-container-lowest border border-light-outline-variant grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center"
                >
                  <div className="lg:col-span-6 flex flex-col gap-gutter-sm">
                    <h3 className="font-headline text-headline-md text-light-on-surface m-0">
                      Map columns and clean duplicates in seconds
                    </h3>
                    <p className="font-body text-body-md text-light-on-surface-variant m-0">
                      Upload CSV or .xlsx spreadsheets, preview mapped fields, and automatically flag invalid email formats before running research.
                    </p>
                  </div>
                  <div className="lg:col-span-6 bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-md font-mono text-mono-sm space-y-2">
                    <div className="flex items-center justify-between text-light-on-surface">
                      <span>alex@northbridge.co.uk</span>
                      <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                        Valid
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-light-on-surface">
                      <span>maya@apexdigital.io</span>
                      <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                        Valid
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-light-on-surface-variant">
                      <span>info@bad-domain</span>
                      <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                        Flagged
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {activePipeTab === 2 && (
                <div
                  role="tabpanel"
                  className="mt-gutter-md p-gutter-lg rounded-xl bg-light-surface-container-lowest border border-light-outline-variant grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center"
                >
                  <div className="lg:col-span-6 flex flex-col gap-gutter-sm">
                    <h3 className="font-headline text-headline-md text-light-on-surface m-0">
                      Public website research cached per company
                    </h3>
                    <p className="font-body text-body-md text-light-on-surface-variant m-0">
                      MailCompass identifies industry, services, and potential opportunities with source URLs—and reuses cached notes when you regenerate drafts.
                    </p>
                  </div>
                  <div className="lg:col-span-6 bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-md space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="font-label text-label-sm text-light-on-surface-variant m-0">
                        Research Brief · Apex Digital
                      </p>
                      <span className="px-2 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm">
                        Source Verified
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface m-0">
                      Paid media retainers for US e-commerce brands; potential opportunity for white-label web development.
                    </p>
                  </div>
                </div>
              )}

              {activePipeTab === 3 && (
                <div
                  role="tabpanel"
                  className="mt-gutter-md p-gutter-lg rounded-xl bg-light-surface-container-lowest border border-light-outline-variant grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center"
                >
                  <div className="lg:col-span-6 flex flex-col gap-gutter-sm">
                    <h3 className="font-headline text-headline-md text-light-on-surface m-0">
                      You control the tone, length, and final words
                    </h3>
                    <p className="font-body text-body-md text-light-on-surface-variant m-0">
                      Switch between 7 tones, shorten or expand drafts, and edit directly in the composer. MailCompass never invents experience or case studies you didn&apos;t provide.
                    </p>
                  </div>
                  <div className="lg:col-span-6 bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-md flex flex-wrap gap-gutter-xs">
                    {["Professional", "Friendly", "Direct", "Conversational", "Persuasive"].map((tone) => (
                      <span
                        key={tone}
                        className="px-3 py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm"
                      >
                        {tone}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {activePipeTab === 4 && (
                <div
                  role="tabpanel"
                  className="mt-gutter-md p-gutter-lg rounded-xl bg-light-surface-container-lowest border border-light-outline-variant grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center"
                >
                  <div className="lg:col-span-6 flex flex-col gap-gutter-sm">
                    <h3 className="font-headline text-headline-md text-light-on-surface m-0">
                      Direct Gmail sending with daily safeguards
                    </h3>
                    <p className="font-body text-body-md text-light-on-surface-variant m-0">
                      Send from your own Google account with duplicate-send prevention, daily limits, test emails, and automatic opt-out suppression.
                    </p>
                  </div>
                  <div className="lg:col-span-6 bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-md flex items-center justify-between">
                    <span className="font-title text-title-md text-light-on-surface">
                      jordan@studionorth.co
                    </span>
                    <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                      Gmail Connected
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Section 4: Grounded Profile & Founder Portrait */}
        <section className="py-section-lg bg-light-surface-container-low border-b border-light-outline-variant">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
            <div className="lg:col-span-6 flex flex-col gap-gutter-md">
              <span className="font-label text-label-sm uppercase tracking-wider text-light-primary">
                Your Voice &amp; Guardrails
              </span>
              <h2 className="font-display text-display-md-mobile md:text-display-md text-light-on-surface text-balance m-0">
                Built around your real profile—never generic fluff
              </h2>
              <p className="font-body text-body-lg text-light-on-surface-variant text-pretty m-0">
                Set up your 5-step Professional Profile once: your services, years of experience, portfolio URL, ideal customer profile, and words to avoid. Every draft stays 100% faithful to your real work.
              </p>
            </div>

            <div className="lg:col-span-6">
              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
                <header className="flex items-center justify-between pb-gutter-md border-b border-light-outline-variant">
                  <div className="flex items-center gap-gutter-md">
                    <img
                      src="https://lh3.googleusercontent.com/aida/ALJJyrALCIAiTAhBXmMfqkag5ns7vNO3uBdEMMqUJCfu03iy_ECoqhQTeuaFVvvxsr-GykKGAYVKZORvoXtfUx0tyMrU-UflC1s5D1u4R3UXZ0bUcXqruxlrh18Plw5FfR8a_7fIauiDlwr5PWdiAK9bpSm1qYi1ainMwvBJ4HIjcqEAfyW7gvbDeS95czHuj7RMWlNRAYUZqYirUWDefKtqLbZhETx8uel6GdMrkOf2Gjqpg1E9d5vZbVoV"
                      alt="Portrait of Jordan Patel, founder of Studio North"
                      className="w-12 h-12 rounded-full object-cover border border-light-outline-variant"
                    />
                    <div>
                      <p className="font-label text-label-sm text-light-on-surface-variant m-0">
                        Professional Profile · Step 2 of 5
                      </p>
                      <h3 className="font-headline text-headline-sm text-light-on-surface m-0">
                        Jordan Patel · Studio North
                      </h3>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-mono text-mono-sm">
                    studionorth.co
                  </span>
                </header>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <div>
                    <p className="font-label text-label-sm text-light-on-surface-variant mb-1 mt-0">
                      Field &amp; Experience
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface font-medium m-0">
                      Product Design &amp; Web Dev · 4 years
                    </p>
                  </div>
                  <div>
                    <p className="font-label text-label-sm text-light-on-surface-variant mb-1 mt-0">
                      Target Audience
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface font-medium m-0">
                      B2B SaaS, agencies, small businesses
                    </p>
                  </div>
                </div>
                <div>
                  <p className="font-label text-label-sm text-light-on-surface-variant mb-2 mt-0">
                    Services &amp; Guardrails
                  </p>
                  <div className="flex flex-wrap gap-gutter-xs">
                    <span className="px-3 py-1 rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm border border-light-outline-variant">
                      Website Redesign
                    </span>
                    <span className="px-3 py-1 rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm border border-light-outline-variant">
                      Workflow Automation
                    </span>
                    <span className="px-3 py-1 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm">
                      Avoid: &quot;synergy&quot;, &quot;10x&quot;
                    </span>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Section 4B: Editorial Highlights Bento */}
        <section id="highlights" className="py-section-lg bg-pattern-dots border-b border-light-outline-variant">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin">
            <div className="max-w-2xl mb-gutter-xl">
              <span className="font-label text-label-sm uppercase tracking-wider text-light-primary">
                Built for Craft
              </span>
              <h2 className="font-display text-display-md-mobile md:text-display-md text-light-on-surface mt-1 mb-gutter-sm text-balance">
                Everything you need to send fewer, better emails
              </h2>
              <p className="font-body text-body-lg text-light-on-surface-variant text-pretty m-0">
                No bloated CRM pipelines or noisy automation. Just clean research, honest writing, and safe Gmail delivery.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
                <div className="w-10 h-10 rounded-lg bg-light-tertiary-container text-light-on-tertiary-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                    bookmarks
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <h3 className="font-headline text-headline-sm text-light-on-surface m-0">
                    Cached Company Briefs
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant m-0">
                    Website summaries, services, and source URLs are saved per company so you can rewrite or switch tones without re-scanning.
                  </p>
                </div>
              </article>

              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
                <div className="w-10 h-10 rounded-lg bg-light-tertiary-container text-light-on-tertiary-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                    tune
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <h3 className="font-headline text-headline-sm text-light-on-surface m-0">
                    Strict Voice Guardrails
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant m-0">
                    Define banned buzzwords, preferred sign-offs, and your exact portfolio link so every message sounds unmistakably like you.
                  </p>
                </div>
              </article>

              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
                <div className="w-10 h-10 rounded-lg bg-light-tertiary-container text-light-on-tertiary-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                    shield
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <h3 className="font-headline text-headline-sm text-light-on-surface m-0">
                    Duplicate &amp; Cap Protection
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant m-0">
                    Built-in suppression lists, daily Gmail caps, and duplicate-send checks protect your domain reputation from day one.
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Section 5: Pricing & Phase 2 Roadmap */}
        <section id="pricing" className="py-section-lg bg-light-surface border-b border-light-outline-variant">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin">
            <div className="text-center max-w-2xl mx-auto mb-gutter-xl">
              <h2 className="font-display text-display-md-mobile md:text-display-md text-light-on-surface mb-gutter-sm mt-0 text-balance">
                Simple pricing for thoughtful outreach
              </h2>
              <p className="font-body text-body-lg text-light-on-surface-variant text-pretty m-0">
                Start free with Google Sign-In, test company research on real prospects, and upgrade when you&apos;re ready.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch mb-gutter-xl">
              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-md">
                  <div>
                    <h3 className="font-headline text-headline-sm text-light-on-surface m-0">Starter Free</h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant m-0">Try the core workflow</p>
                  </div>
                  <p className="font-display text-display-md text-light-on-surface tabular-nums m-0">
                    $0<span className="font-body text-body-sm text-light-on-surface-variant">/mo</span>
                  </p>
                  <ul className="space-y-2.5 font-body text-body-sm text-light-on-surface-variant list-none p-0 m-0">
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">check_circle</span>
                      25 company researches / mo
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">check_circle</span>
                      50 personalized drafts / mo
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">check_circle</span>
                      1 Gmail connection
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full py-2.5 px-gutter-md rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change cursor-pointer"
                >
                  <span>Start Free</span>
                </button>
              </article>

              <article className="bg-brand-navy text-light-on-primary border-2 border-light-primary rounded-xl p-gutter-lg flex flex-col justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-headline text-headline-sm text-light-on-primary m-0">Pro Outreach</h3>
                      <p className="font-body text-body-sm text-light-inverse-on-surface m-0">For founders &amp; consultants</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm">
                      Popular
                    </span>
                  </div>
                  <p className="font-display text-display-md text-light-on-primary tabular-nums m-0">
                    $29<span className="font-body text-body-sm text-light-inverse-on-surface">/mo</span>
                  </p>
                  <ul className="space-y-2.5 font-body text-body-sm text-light-inverse-on-surface list-none p-0 m-0">
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-light-inverse-primary" aria-hidden="true">check_circle</span>
                      300 company researches / mo
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-light-inverse-primary" aria-hidden="true">check_circle</span>
                      Unlimited tone rewrites
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-light-inverse-primary" aria-hidden="true">check_circle</span>
                      Unlimited campaigns &amp; templates
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full py-2.5 px-gutter-md rounded bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change border-0 cursor-pointer"
                >
                  <span>Start Pro Trial</span>
                </button>
              </article>

              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-md">
                  <div>
                    <h3 className="font-headline text-headline-sm text-light-on-surface m-0">Agency Scale</h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant m-0">For active outreach teams</p>
                  </div>
                  <p className="font-display text-display-md text-light-on-surface tabular-nums m-0">
                    $79<span className="font-body text-body-sm text-light-on-surface-variant">/mo</span>
                  </p>
                  <ul className="space-y-2.5 font-body text-body-sm text-light-on-surface-variant list-none p-0 m-0">
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">check_circle</span>
                      1,200 company researches / mo
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">check_circle</span>
                      Priority research caching
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">check_circle</span>
                      Early access to Phase 2 follow-ups
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full py-2.5 px-gutter-md rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change cursor-pointer"
                >
                  <span>Choose Agency</span>
                </button>
              </article>
            </div>

            <div
              id="faq"
              className="bg-light-surface-container-low border border-light-outline-variant rounded-xl p-gutter-lg flex flex-col md:flex-row md:items-center justify-between gap-gutter-md"
            >
              <div>
                <p className="font-title text-title-md text-light-on-surface m-0">Coming next in Phase 2</p>
                <p className="font-body text-body-sm text-light-on-surface-variant m-0">
                  Follow-up sequences (Day 4 / 8 / 14), Lead Fit Scoring, MX Email Verification, and Reply Assistant.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-sm shrink-0">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">schedule</span>
                <span>Roadmap</span>
              </span>
            </div>
          </div>
        </section>

        {/* Final CTA: Rich Midnight Navy Compass Pattern + Outbox Preview */}
        <section className="py-section-lg bg-pattern-compass text-light-on-primary">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
            <div className="lg:col-span-7 flex flex-col items-start gap-gutter-lg">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm">
                <span className="w-2 h-2 rounded-full bg-light-surface-container-lowest anim-pulse-dot" aria-hidden="true" />
                <span>2-Minute Google Setup · No Credit Card Required</span>
              </span>
              <h2 className="font-display text-display-md-mobile md:text-display-lg text-light-on-primary text-balance m-0">
                Ready to send cold emails that sound like you?
              </h2>
              <p className="font-body text-body-lg text-light-inverse-on-surface max-w-prose text-pretty m-0">
                Connect your Gmail, import your first lead list, and send thoughtful, researched outreach—one approved message at a time.
              </p>
              <div className="flex flex-wrap items-center gap-gutter-md">
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-3.5 rounded bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change border-0 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px] text-light-primary" aria-hidden="true">
                    login
                  </span>
                  <span>Continue with Google</span>
                </button>
                <a
                  href="#workbench"
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3.5 rounded border border-light-outline-variant text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change no-underline"
                >
                  <span>Try Live Composer</span>
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    arrow_upward
                  </span>
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-lg pt-gutter-sm font-body text-body-sm text-light-inverse-on-surface">
                <span className="inline-flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
                  Direct Gmail OAuth
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
                  Zero auto-blasts
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
                  Cancel anytime
                </span>
              </div>
            </div>

            {/* Right: Elevated Outbox Preview Card */}
            <div className="lg:col-span-5">
              <div className="bg-light-surface-container-lowest text-light-on-surface rounded-xl border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between pb-gutter-sm border-b border-light-outline-variant">
                  <div>
                    <p className="font-label text-label-sm text-light-on-surface-variant m-0">Campaign Outbox</p>
                    <p className="font-headline text-headline-sm text-light-on-surface m-0">Q1 Web Redesign Leads</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-mono text-mono-sm">
                    Gmail Ready
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="p-gutter-sm rounded-lg bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
                    <div>
                      <p className="font-title text-title-md text-light-on-surface m-0">Northbridge Software</p>
                      <p className="font-mono text-mono-sm text-light-on-surface-variant m-0">alex@northbridge.co.uk</p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-light-primary/10 text-light-primary font-label text-label-sm">
                      Ready
                    </span>
                  </div>

                  <div className="p-gutter-sm rounded-lg bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
                    <div>
                      <p className="font-title text-title-md text-light-on-surface m-0">Apex Digital Agency</p>
                      <p className="font-mono text-mono-sm text-light-on-surface-variant m-0">maya@apexdigital.io</p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm">
                      In Review
                    </span>
                  </div>

                  <div className="p-gutter-sm rounded-lg bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
                    <div>
                      <p className="font-title text-title-md text-light-on-surface m-0">Kestrel Logistics</p>
                      <p className="font-mono text-mono-sm text-light-on-surface-variant m-0">liam@kestreltech.com.au</p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                      Sent
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-light-surface-container-lowest border-t border-light-outline-variant py-section-sm">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm">
            <img
              src="/media/mailcompass-logo.png"
              alt="MailCompass"
              className="h-7 w-auto object-contain"
            />
            <span className="font-body text-body-sm text-light-on-surface-variant">
              · Personal Outreach Studio
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-lg font-body text-body-sm text-light-on-surface-variant">
            <a href="#human-ai" className="hover:text-light-on-surface no-underline text-light-on-surface-variant">
              Features
            </a>
            <a href="#workflow" className="hover:text-light-on-surface no-underline text-light-on-surface-variant">
              Workflow
            </a>
            <a href="#pricing" className="hover:text-light-on-surface no-underline text-light-on-surface-variant">
              Pricing
            </a>
            <a href="#faq" className="hover:text-light-on-surface no-underline text-light-on-surface-variant">
              Help Center
            </a>
            <a href="#top" className="hover:text-light-on-surface no-underline text-light-on-surface-variant">
              Privacy Policy
            </a>
            <a href="#top" className="hover:text-light-on-surface no-underline text-light-on-surface-variant">
              Terms &amp; Conditions
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
