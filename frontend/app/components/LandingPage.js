"use client";
import { useEffect, useRef, useState } from "react";
import "../landing.css";
import { CheckIcon, LogoMark, MailIcon } from "./Icons";

function Reveal({ children, delay = 0, className = "" }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`lp-reveal ${visible ? "is-visible" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Create Your Account",
    desc: "Sign in securely using your Google account in seconds.",
  },
  {
    step: "02",
    title: "Set Up Your AI Profile",
    desc: "Tell LeadMail about your business, experience, services, and target audience once.",
  },
  {
    step: "03",
    title: "Import Your Leads",
    desc: "Upload your CSV or Excel spreadsheet containing prospect and company information.",
  },
  {
    step: "04",
    title: "Research Your Prospects",
    desc: "AI analyzes available public business information to understand each company's industry, services, and potential opportunities.",
  },
  {
    step: "05",
    title: "Generate Personalized Emails",
    desc: "LeadMail matches your services with the prospect's business and creates a relevant outreach email.",
  },
  {
    step: "06",
    title: "Review and Customize",
    desc: "Edit, rewrite, regenerate, or change the tone of your email before sending.",
  },
  {
    step: "07",
    title: "Send and Manage",
    desc: "Send through your connected Gmail account and manage your outreach activity.",
  },
];

const CORE_FEATURES = [
  {
    tag: "Profile",
    title: "AI Professional Profile",
    subtitle: "Teach AI about your business once.",
    points: [
      "Company, brand details & years of experience",
      "Services, expertise & unique selling points",
      "Target industries, countries & ideal customer profile",
      "Email tone preferences & custom signature",
    ],
  },
  {
    tag: "Research",
    title: "AI Prospect Research",
    subtitle: "Understand your prospects before reaching out.",
    points: [
      "Company website & services analysis",
      "Industry & target audience identification",
      "Potential business opportunities & service fit",
      "Research source references for every lead",
    ],
  },
  {
    tag: "Drafting",
    title: "Personalized Email Generation",
    subtitle: "Create relevant emails for every individual prospect.",
    points: [
      "Personalized cold & business introduction emails",
      "Tailored sales pitches & partnership outreach",
      "Custom call to action & automatic signatures",
      "Avoid generic templates across your list",
    ],
  },
  {
    tag: "Matching",
    title: "Smart Service Matching",
    subtitle: "Pitch the right service to the right business.",
    points: [
      "Matches your services to each prospect's profile",
      "Suggests relevant opportunities (never fabricated needs)",
      "Example: Real Estate → Lead capture & property portal",
      "Keeps pitches grounded in real company context",
    ],
  },
  {
    tag: "Import",
    title: "CSV & Excel Lead Import",
    subtitle: "Bring your existing lead lists into one workspace.",
    points: [
      "CSV and Excel (.xlsx) spreadsheet upload",
      "Automatic column detection & import preview",
      "Duplicate detection & email format validation",
      "Invalid row identification before outreach",
    ],
  },
  {
    tag: "Editor",
    title: "AI Email Editor",
    subtitle: "Generate an email. Make it yours.",
    points: [
      "Edit subject & body directly in the workspace",
      "Rewrite, regenerate, shorten, or expand drafts",
      "Switch tones: Professional, Friendly, Direct, Concise",
      "Save drafts or copy email content in one click",
    ],
  },
  {
    tag: "Delivery",
    title: "Gmail Integration",
    subtitle: "Send directly from your own Gmail account.",
    points: [
      "Secure Google OAuth 2.0 authentication",
      "One-click email sending after human review",
      "Duplicate sending prevention & daily rate limits",
      "Built-in unsubscribe link & suppression list",
    ],
  },
  {
    tag: "Campaigns",
    title: "Lead & Campaign Management",
    subtitle: "Keep every prospect and campaign organized.",
    points: [
      "Search, filter, and track lead statuses",
      "Campaign-specific AI instructions & tone",
      "Sent email history & outreach activity overview",
      "Centralized workspace instead of scattered sheets",
    ],
  },
];

const DEMO_PROSPECTS = [
  {
    id: "realestate",
    company: "Example Real Estate Co.",
    to: "hello@examplecompany.com",
    contact: "Alex",
    industry: "Real Estate",
    matchedService: "Lead Capture & Automation",
    subject: {
      Professional: "Exploring workflow automation for Example Real Estate Co.",
      Friendly: "Quick idea for Example Real Estate Co.'s inquiry workflow",
      Direct: "Automating property inquiries at Example Real Estate Co.",
    },
    insight:
      "Your team handles property listings and buyer inquiries across multiple locations.",
    pitch:
      "We build custom software and automation solutions that help real estate teams manage leads, streamline follow-ups, and reduce repetitive administrative work.",
    cta: "Would you be open to a brief conversation about your current workflow?",
  },
  {
    id: "agency",
    company: "BrightPeak Marketing",
    to: "founders@brightpeak.example",
    contact: "Jordan",
    industry: "Digital Agency",
    matchedService: "Custom Web Development",
    subject: {
      Professional: "Supporting BrightPeak Marketing with white-label web builds",
      Friendly: "Loved BrightPeak's recent client campaigns — quick thought",
      Direct: "Dedicated dev capacity for BrightPeak Marketing",
    },
    insight:
      "BrightPeak focuses on paid acquisition and SEO campaigns for regional retail brands.",
    pitch:
      "We partner with marketing agencies to build high-converting landing pages and custom web portals so your team can deliver faster without expanding full-time headcount.",
    cta: "Open to a 10-minute chat to see if we could support your upcoming client launches?",
  },
  {
    id: "saas",
    company: "MetricFlow Software",
    to: "growth@metricflow.example",
    contact: "Priya",
    industry: "B2B SaaS",
    matchedService: "AI Workflow Integration",
    subject: {
      Professional: "Streamlining customer onboarding at MetricFlow Software",
      Friendly: "Congrats on MetricFlow's recent product updates!",
      Direct: "Reducing manual onboarding steps for MetricFlow",
    },
    insight:
      "MetricFlow helps operations teams track KPIs and export weekly executive reports.",
    pitch:
      "We help B2B SaaS teams automate data-import pipelines and customer onboarding workflows, cutting manual setup time for new accounts.",
    cta: "Would it make sense to share a couple of ideas tailored to MetricFlow?",
  },
];

const AUDIENCES = [
  { role: "Freelancers", desc: "Find potential clients and generate personalized pitches for your services." },
  { role: "Software Agencies", desc: "Pitch website development, custom software, and automation services." },
  { role: "Marketing Agencies", desc: "Generate personalized outreach for SEO, ads, and growth services." },
  { role: "Sales Professionals", desc: "Research prospects and prepare relevant sales emails faster." },
  { role: "Startup Founders", desc: "Reach potential customers, business partners, and early adopters." },
  { role: "SaaS Companies", desc: "Create personalized product pitches for relevant B2B prospects." },
  { role: "Consultants", desc: "Introduce advisory services and highlight relevant opportunities." },
  { role: "BD Teams", desc: "Organize prospect research, campaigns, and business introductions." },
];

const USE_CASES = [
  {
    title: "Website Development Agency",
    scenario: "Offering website redesign and lead capture to real estate businesses.",
    steps: [
      "Upload 100 real estate company leads via CSV",
      "AI analyzes available company website information",
      "Identifies website and property-portal opportunities",
      "Generates personalized pitches for review and Gmail send",
    ],
  },
  {
    title: "Digital Marketing Agency",
    scenario: "Pitching SEO and digital marketing services to local businesses.",
    steps: [
      "Import business leads from Excel",
      "Analyze company online presence and positioning",
      "Match SEO and ad services to relevant gaps",
      "Review and send tailored marketing pitches",
    ],
  },
  {
    title: "Software Development Company",
    scenario: "Offering custom workflow automation and CRM/ERP systems.",
    steps: [
      "Set software & automation services in your AI Profile",
      "Import potential B2B client spreadsheets",
      "Research each company's operations and scale",
      "Generate and send tailored software outreach",
    ],
  },
  {
    title: "Freelancers & Consultants",
    scenario: "Introducing design, development, or advisory services with portfolio links.",
    steps: [
      "Add skills, achievements, and portfolio URLs once",
      "Upload target prospect contacts",
      "Generate warm, human-sounding introductions",
      "Review, customize tone, and send via Gmail",
    ],
  },
  {
    title: "SaaS Sales Team",
    scenario: "Introducing a B2B SaaS product to qualified business prospects.",
    steps: [
      "Define product value props and ideal customer profile",
      "Import prospect lists into dedicated campaigns",
      "Research company context automatically",
      "Generate and track outreach from one workspace",
    ],
  },
];

const COMPARISON_ROWS = [
  ["Company research", "Manual", "AI-assisted"],
  ["Email writing", "Manual", "AI-generated drafts"],
  ["Personalization", "Individual effort", "AI-assisted"],
  ["Lead import", "Spreadsheet-based", "CSV / Excel import"],
  ["Service matching", "Manual", "AI-assisted"],
  ["Email rewriting", "Manual", "AI rewriting & tone control"],
  ["Lead management", "Separate tools", "Centralized workspace"],
  ["Campaign organization", "Manual", "Built-in"],
  ["Gmail sending", "Separate application", "Integrated"],
  ["Activity history", "Manual", "Built-in"],
];

const COMING_SOON = [
  { title: "Automated Follow-ups", desc: "Schedule personalized follow-up sequences." },
  { title: "AI Lead Finder", desc: "Discover relevant business prospects with advanced filters." },
  { title: "Advanced Analytics", desc: "Understand campaign performance and reply rates." },
  { title: "Email Verification", desc: "Check email validity before outreach." },
  { title: "AI Lead Scoring", desc: "Prioritize prospects based on business relevance." },
  { title: "AI Reply Assistant", desc: "Generate suggested responses to incoming replies." },
  { title: "Team Workspace", desc: "Collaborate with your sales and marketing teams." },
  { title: "CRM Integrations", desc: "Connect outreach with your existing CRM." },
  { title: "Email Scheduling", desc: "Schedule reviewed emails for later." },
  { title: "Multi-language Support", desc: "Generate outreach in different languages." },
];

const FAQS = [
  {
    q: "What is LeadMail?",
    a: "LeadMail is an AI-powered email outreach platform that helps businesses and professionals research prospects, generate personalized sales emails, manage leads, and send emails through Gmail.",
  },
  {
    q: "How does LeadMail generate personalized emails?",
    a: "LeadMail combines your professional profile, services, campaign instructions, and available prospect information to generate a relevant outreach email.",
  },
  {
    q: "Do I need to provide my business details?",
    a: "Yes. Your professional profile helps AI understand what you offer, your target audience, and how your emails should be written.",
  },
  {
    q: "Can I upload Excel and CSV files?",
    a: "Yes. You can import lead lists using CSV and Excel files containing email addresses and optional company information.",
  },
  {
    q: "Can I send emails directly from LeadMail?",
    a: "Yes. After connecting your Gmail account and reviewing your email, you can send it directly from the workspace.",
  },
  {
    q: "Can I edit AI-generated emails?",
    a: "Yes. You can edit, rewrite, regenerate, shorten, and customize generated emails before sending.",
  },
  {
    q: "Does LeadMail find new leads?",
    a: "The initial version focuses on importing and researching your existing leads. Built-in lead discovery is planned for a future release.",
  },
  {
    q: "Can I use LeadMail as a freelancer or agency?",
    a: "Yes. LeadMail is designed for freelancers, agencies, sales professionals, startups, consultants, and businesses.",
  },
  {
    q: "Does LeadMail guarantee replies or sales?",
    a: "No. LeadMail helps improve research, relevance, and outreach productivity. Results depend on your offer, audience, email deliverability, and market conditions.",
  },
  {
    q: "Can I use my own Gmail account?",
    a: "Yes. You can connect your Google account and send reviewed emails through your own Gmail identity, subject to Google's policies and sending limits.",
  },
];

export default function LandingPage({ onSignIn, onConnectGmail }) {
  const [openFaq, setOpenFaq] = useState(0);
  const [mediaMode, setMediaMode] = useState("video");
  const [activeStep, setActiveStep] = useState(0);
  const [demoIdx, setDemoIdx] = useState(0);
  const [demoTone, setDemoTone] = useState("Professional");

  const activeProspect = DEMO_PROSPECTS[demoIdx];

  return (
    <div className="lp-root">
      {/* 1. Sticky Glass Header */}
      <header className="lp-header">
        <div
          style={{ maxWidth: 1200, margin: "0 auto", padding: "0 24px", height: 68 }}
          className="flex items-center justify-between gap-4"
        >
          <a href="#top" className="flex items-center gap-2.5 no-underline text-[#0F172A]">
            <LogoMark className="w-7 h-7 text-[#2563EB]" />
            <span className="lp-display font-extrabold text-xl tracking-tight">LeadMail</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-[#0F172A] no-underline text-slate-600">Features</a>
            <a href="#how-it-works" className="hover:text-[#0F172A] no-underline text-slate-600">How It Works</a>
            <a href="#demo" className="hover:text-[#0F172A] no-underline text-slate-600">Live Demo</a>
            <a href="#use-cases" className="hover:text-[#0F172A] no-underline text-slate-600">Use Cases</a>
            <a href="#pricing" className="hover:text-[#0F172A] no-underline text-slate-600">Pricing</a>
            <a href="#faq" className="hover:text-[#0F172A] no-underline text-slate-600">FAQ</a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onSignIn}
              className="lp-btn-secondary"
              style={{ padding: "8px 16px", fontSize: 14 }}
            >
              Login
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="lp-btn-primary"
              style={{ padding: "9px 18px", fontSize: 14 }}
            >
              Get Started Free
            </button>
          </div>
        </div>
      </header>

      {/* 2. Hero Section */}
      <section
        id="top"
        className="lp-hero-bg"
        style={{ padding: "64px 24px 84px", borderBottom: "1px solid #E2E8F0" }}
      >
        <div
          style={{ maxWidth: 1200, margin: "0 auto" }}
          className="grid lg:grid-cols-12 gap-12 items-center"
        >
          <div className="lg:col-span-6 space-y-6">
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 14px",
                borderRadius: 999,
                background: "#EFF6FF",
                border: "1px solid #BFDBFE",
                color: "#2563EB",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <span
                className="lp-pulse-dot"
                style={{ width: 8, height: 8, borderRadius: "50%", background: "#2563EB" }}
              />
              LeadMail — Research. Personalize. Send.
            </div>

            <h1
              className="lp-display"
              style={{
                fontSize: "clamp(2.2rem, 4.2vw, 3.35rem)",
                fontWeight: 800,
                lineHeight: 1.1,
                letterSpacing: "-0.025em",
                color: "#0F172A",
                margin: 0,
              }}
            >
              From Lead Lists to Personalized Sales Emails
            </h1>

            <p style={{ fontSize: 18, lineHeight: 1.65, color: "#475569", maxWidth: 540 }}>
              LeadMail researches your prospects, understands your services, and generates relevant outreach emails tailored to every business — all from one simple workspace.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <button
                type="button"
                onClick={onSignIn}
                className="lp-btn-primary"
                style={{ padding: "14px 24px", fontSize: 15 }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                Get Started Free with Google
              </button>
              <a
                href="#demo"
                className="lp-btn-secondary no-underline"
                style={{ padding: "14px 22px", fontSize: 15 }}
              >
                Try Interactive Demo
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-2 text-xs font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <CheckIcon className="w-4 h-4 text-[#2563EB]" /> CSV & Excel Import
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckIcon className="w-4 h-4 text-[#2563EB]" /> AI Prospect Research
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckIcon className="w-4 h-4 text-[#2563EB]" /> Human-Reviewed Gmail Send
              </span>
            </div>
          </div>

          <div className="lg:col-span-6 relative">
            {/* Floating Animated Status Badges */}
            <div
              className="lp-float-1 hidden sm:flex items-center gap-2"
              style={{
                position: "absolute",
                top: -16,
                right: 18,
                zIndex: 10,
                background: "#FFFFFF",
                border: "1px solid #E2E8F0",
                borderRadius: 12,
                padding: "8px 14px",
                boxShadow: "0 12px 28px -8px rgba(15, 23, 42, 0.14)",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#10B981" }} />
              Gmail OAuth Connected
            </div>

            <div
              className="lp-float-2 hidden sm:flex items-center gap-2"
              style={{
                position: "absolute",
                bottom: -16,
                left: 18,
                zIndex: 10,
                background: "#0F172A",
                color: "#FFFFFF",
                borderRadius: 12,
                padding: "9px 14px",
                boxShadow: "0 12px 28px -8px rgba(15, 23, 42, 0.25)",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <span style={{ color: "#60A5FA" }}>AI Match:</span> Services → Prospect Business
            </div>

            <div
              style={{
                borderRadius: 20,
                border: "1px solid #E2E8F0",
                background: "#F8FAFC",
                padding: 12,
                boxShadow: "0 24px 48px -18px rgba(15, 23, 42, 0.14)",
              }}
            >
              <div className="flex items-center justify-between px-2 pb-2.5">
                <div className="flex items-center gap-1.5">
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#CBD5E1" }} />
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#CBD5E1" }} />
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#CBD5E1" }} />
                  <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 600, color: "#64748B" }}>
                    LeadMail Workspace
                  </span>
                </div>
                <div
                  style={{
                    display: "inline-flex",
                    background: "#FFFFFF",
                    border: "1px solid #E2E8F0",
                    borderRadius: 10,
                    padding: 3,
                    gap: 2,
                  }}
                >
                  {[
                    { id: "video", label: "Video" },
                    { id: "gif", label: "GIF" },
                    { id: "image", label: "Mockup" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMediaMode(m.id)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 7,
                        fontSize: 11,
                        fontWeight: 600,
                        border: "none",
                        cursor: "pointer",
                        background: mediaMode === m.id ? "#2563EB" : "transparent",
                        color: mediaMode === m.id ? "#FFFFFF" : "#475569",
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                style={{
                  borderRadius: 14,
                  overflow: "hidden",
                  border: "1px solid #E2E8F0",
                  background: "#FFFFFF",
                  aspectRatio: "16 / 9",
                }}
              >
                {mediaMode === "video" && (
                  <video
                    src="/media/leadmail-hero-demo.mp4"
                    poster="/media/hero-workspace.png"
                    autoPlay
                    muted
                    loop
                    playsInline
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                )}
                {mediaMode === "gif" && (
                  <img
                    src="/media/leadmail-workflow.gif"
                    alt="LeadMail AI Outreach Workflow Animation"
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                )}
                {mediaMode === "image" && (
                  <img
                    src="/media/hero-workspace.png"
                    alt="LeadMail Workspace Interface"
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Problem & Solution Comparison */}
      <section style={{ padding: "80px 24px", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0" }}>
        <div style={{ maxWidth: 960, margin: "0 auto" }}>
          <Reveal>
            <div style={{ textAlign: "center", maxWidth: 660, margin: "0 auto 44px" }}>
              <h2 className="lp-display" style={{ fontSize: 32, fontWeight: 800, margin: 0 }}>
                Why Teams Switch from Manual Outreach to LeadMail
              </h2>
              <p style={{ color: "#475569", marginTop: 12, fontSize: 16, lineHeight: 1.6 }}>
                Anyone can generate generic text with ChatGPT. LeadMail runs the complete workflow: understand the prospect, match your services, draft a relevant pitch, and send from your Gmail.
              </p>
            </div>
          </Reveal>

          <Reveal delay={100}>
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid #E2E8F0",
                borderRadius: 18,
                overflow: "hidden",
                boxShadow: "0 12px 30px -16px rgba(15, 23, 42, 0.12)",
              }}
            >
              <div
                className="grid grid-cols-3"
                style={{ background: "#0F172A", color: "#FFFFFF", padding: "16px 24px", fontSize: 14, fontWeight: 700 }}
              >
                <div>Workflow Step</div>
                <div style={{ color: "#94A3B8" }}>Manual Outreach</div>
                <div style={{ color: "#60A5FA" }}>With LeadMail</div>
              </div>
              {COMPARISON_ROWS.map(([feat, manual, leadmail], idx) => (
                <div
                  key={feat}
                  className="grid grid-cols-3 items-center"
                  style={{
                    padding: "14px 24px",
                    fontSize: 14,
                    borderTop: idx > 0 ? "1px solid #E2E8F0" : "none",
                  }}
                >
                  <div style={{ fontWeight: 600, color: "#0F172A" }}>{feat}</div>
                  <div style={{ color: "#64748B" }}>{manual}</div>
                  <div style={{ color: "#2563EB", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                    <CheckIcon className="w-4 h-4 shrink-0" />
                    {leadmail}
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* 4. Interactive How LeadMail Works */}
      <section id="how-it-works" style={{ padding: "84px 24px", borderBottom: "1px solid #E2E8F0" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto" }} className="grid lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-5">
            <Reveal>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#2563EB" }}>
                How LeadMail Works
              </span>
              <h2 className="lp-display" style={{ fontSize: 32, fontWeight: 800, margin: "8px 0 12px" }}>
                Upload leads. Research prospects. Review and send.
              </h2>
              <p style={{ color: "#475569", lineHeight: 1.65, fontSize: 15 }}>
                Click any step on the right or watch the animated workflow below to see how LeadMail turns raw spreadsheets into tailored outreach.
              </p>

              <div style={{ borderRadius: 16, border: "1px solid #E2E8F0", background: "#F8FAFC", padding: 12, marginTop: 20 }}>
                <video
                  src="/media/leadmail-workflow.mp4"
                  poster="/media/workflow-research.png"
                  autoPlay
                  muted
                  loop
                  playsInline
                  controls
                  style={{ width: "100%", borderRadius: 12, border: "1px solid #E2E8F0", display: "block" }}
                />
              </div>
            </Reveal>
          </div>

          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-4">
            {HOW_IT_WORKS.map((item, i) => (
              <Reveal key={item.step} delay={i * 50}>
                <div
                  onClick={() => setActiveStep(i)}
                  className={`lp-step-item ${activeStep === i ? "active" : ""}`}
                  style={{ padding: 22, height: "100%" }}
                >
                  <div
                    style={{
                      display: "inline-block",
                      fontSize: 11,
                      fontWeight: 700,
                      color: activeStep === i ? "#FFFFFF" : "#2563EB",
                      background: activeStep === i ? "#2563EB" : "#EFF6FF",
                      border: "1px solid #BFDBFE",
                      padding: "4px 10px",
                      borderRadius: 8,
                      marginBottom: 12,
                    }}
                  >
                    Step {item.step}
                  </div>
                  <h3 className="lp-display" style={{ fontSize: 16, fontWeight: 700, margin: "0 0 6px" }}>
                    {item.title}
                  </h3>
                  <p style={{ fontSize: 13.5, color: "#475569", lineHeight: 1.55, margin: 0 }}>{item.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Interactive AI Email Generation Demo */}
      <section id="demo" style={{ padding: "84px 24px", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }} className="grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-5">
            <Reveal>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#2563EB" }}>
                Interactive Email Preview
              </span>
              <h2 className="lp-display" style={{ fontSize: 32, fontWeight: 800, margin: "8px 0 12px" }}>
                Watch LeadMail Adapt to Every Prospect
              </h2>
              <p style={{ color: "#475569", fontSize: 15, lineHeight: 1.6 }}>
                Switch between sample prospects and tones to see how LeadMail connects your services to each company’s business.
              </p>

              <div style={{ marginTop: 18 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 8 }}>
                  1. Choose a Prospect:
                </div>
                <div className="flex flex-wrap gap-2">
                  {DEMO_PROSPECTS.map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setDemoIdx(idx)}
                      style={{
                        padding: "8px 14px",
                        borderRadius: 10,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                        border: demoIdx === idx ? "1px solid #2563EB" : "1px solid #E2E8F0",
                        background: demoIdx === idx ? "#2563EB" : "#FFFFFF",
                        color: demoIdx === idx ? "#FFFFFF" : "#0F172A",
                      }}
                    >
                      {p.industry}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 8 }}>
                  2. Switch Email Tone:
                </div>
                <div className="flex flex-wrap gap-2">
                  {["Professional", "Friendly", "Direct"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDemoTone(t)}
                      style={{
                        padding: "7px 13px",
                        borderRadius: 9,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                        border: demoTone === t ? "1px solid #0F172A" : "1px solid #E2E8F0",
                        background: demoTone === t ? "#0F172A" : "#FFFFFF",
                        color: demoTone === t ? "#FFFFFF" : "#475569",
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </Reveal>
          </div>

          <div className="lg:col-span-7">
            <Reveal delay={100}>
              <div
                key={`${activeProspect.id}-${demoTone}`}
                className="lp-fade-swap"
                style={{
                  borderRadius: 18,
                  border: "1px solid #E2E8F0",
                  background: "#FFFFFF",
                  boxShadow: "0 18px 40px -18px rgba(15, 23, 42, 0.14)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    padding: "14px 22px",
                    background: "#0F172A",
                    color: "#FFFFFF",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 12,
                  }}
                >
                  <span>
                    Matched Service:{" "}
                    <strong style={{ color: "#60A5FA" }}>{activeProspect.matchedService}</strong>
                  </span>
                  <span style={{ color: "#94A3B8" }}>Tone: {demoTone}</span>
                </div>

                <div style={{ padding: "16px 24px", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", fontSize: 13.5 }}>
                  <div style={{ marginBottom: 4 }}>
                    <span style={{ color: "#64748B", display: "inline-block", width: 64 }}>To:</span>
                    <strong style={{ color: "#0F172A" }}>{activeProspect.to}</strong>
                  </div>
                  <div>
                    <span style={{ color: "#64748B", display: "inline-block", width: 64 }}>Subject:</span>
                    <strong style={{ color: "#0F172A" }}>{activeProspect.subject[demoTone]}</strong>
                  </div>
                </div>

                <div style={{ padding: 24, fontSize: 14.5, lineHeight: 1.7, color: "#334155" }} className="space-y-3.5">
                  <p style={{ margin: 0 }}>Hi {activeProspect.contact},</p>
                  <p style={{ margin: 0 }}>
                    I came across <strong>{activeProspect.company}</strong> and noticed that{" "}
                    {activeProspect.insight.charAt(0).toLowerCase() + activeProspect.insight.slice(1)}
                  </p>
                  <p style={{ margin: 0 }}>{activeProspect.pitch}</p>
                  <p style={{ margin: 0 }}>{activeProspect.cta}</p>
                  <div style={{ paddingTop: 6, color: "#64748B", fontSize: 13.5 }}>
                    Best regards,
                    <br />
                    <strong style={{ color: "#0F172A" }}>Your Name</strong> · Your Company
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 6. Core Features & Visual Showcase */}
      <section id="features" style={{ padding: "84px 24px", borderBottom: "1px solid #E2E8F0" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto" }}>
          <Reveal>
            <div style={{ textAlign: "center", maxWidth: 680, margin: "0 auto 52px" }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#2563EB" }}>
                Core Features
              </span>
              <h2 className="lp-display" style={{ fontSize: 32, fontWeight: 800, margin: "8px 0 12px" }}>
                Everything You Need for Relevant B2B Outreach
              </h2>
              <p style={{ color: "#475569", fontSize: 16 }}>
                Eight integrated capabilities designed to turn an existing list of prospects into researched, personalized, ready-to-send business emails.
              </p>
            </div>
          </Reveal>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5 mb-14">
            {CORE_FEATURES.map((f, i) => (
              <Reveal key={f.title} delay={i * 45}>
                <div className="lp-card" style={{ padding: 24, height: "100%" }}>
                  <span
                    style={{
                      display: "inline-block",
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#2563EB",
                      background: "#EFF6FF",
                      padding: "3px 9px",
                      borderRadius: 6,
                      marginBottom: 10,
                    }}
                  >
                    {f.tag}
                  </span>
                  <h3 className="lp-display" style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
                    {f.title}
                  </h3>
                  <p style={{ fontSize: 12.5, fontWeight: 600, color: "#2563EB", margin: "4px 0 14px" }}>
                    {f.subtitle}
                  </p>
                  <ul style={{ listStyle: "none", padding: 0, margin: 0 }} className="space-y-2 text-sm text-slate-600">
                    {f.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <CheckIcon className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>

          {/* Generated Nano Banana Images + GIF Showcase */}
          <div className="grid md:grid-cols-3 gap-6">
            <Reveal delay={0}>
              <div className="lp-card" style={{ padding: 16 }}>
                <img
                  src="/media/workflow-research.png"
                  alt="AI Prospect Research and Service Matching"
                  style={{ width: "100%", borderRadius: 12, border: "1px solid #E2E8F0", aspectRatio: "16/9", objectFit: "cover", marginBottom: 12 }}
                />
                <h4 className="lp-display" style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>AI Research & Service Matching</h4>
                <p style={{ fontSize: 13, color: "#64748B", margin: "6px 0 0" }}>
                  Maps your services to each company’s public business profile.
                </p>
              </div>
            </Reveal>
            <Reveal delay={80}>
              <div className="lp-card" style={{ padding: 16 }}>
                <img
                  src="/media/leadmail-csv-to-gmail.gif"
                  alt="CSV to Personalized Gmail Outreach GIF"
                  style={{ width: "100%", borderRadius: 12, border: "1px solid #E2E8F0", aspectRatio: "16/9", objectFit: "cover", marginBottom: 12 }}
                />
                <h4 className="lp-display" style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>CSV & Excel to Personalized Drafts</h4>
                <p style={{ fontSize: 13, color: "#64748B", margin: "6px 0 0" }}>
                  Animated workflow from spreadsheet import to tailored email output.
                </p>
              </div>
            </Reveal>
            <Reveal delay={160}>
              <div className="lp-card" style={{ padding: 16 }}>
                <img
                  src="/media/gmail-send.png"
                  alt="Gmail Integration and Human-Reviewed Send"
                  style={{ width: "100%", borderRadius: 12, border: "1px solid #E2E8F0", aspectRatio: "16/9", objectFit: "cover", marginBottom: 12 }}
                />
                <h4 className="lp-display" style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Human-Reviewed Gmail Sending</h4>
                <p style={{ fontSize: 13, color: "#64748B", margin: "6px 0 0" }}>
                  Approve, edit, or regenerate any draft before sending from your Gmail.
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 7. Audiences & Use Cases */}
      <section id="use-cases" style={{ padding: "84px 24px", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto" }} className="space-y-16">
          <div>
            <Reveal>
              <div style={{ textAlign: "center", maxWidth: 640, margin: "0 auto 40px" }}>
                <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#2563EB" }}>
                  Who Can Use LeadMail
                </span>
                <h2 className="lp-display" style={{ fontSize: 30, fontWeight: 800, margin: "8px 0 0" }}>
                  Built for Freelancers, Agencies & B2B Teams
                </h2>
              </div>
            </Reveal>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {AUDIENCES.map((a, i) => (
                <Reveal key={a.role} delay={i * 40}>
                  <div className="lp-card" style={{ padding: 20, height: "100%" }}>
                    <h3 className="lp-display" style={{ fontSize: 15, fontWeight: 700, margin: "0 0 6px" }}>{a.role}</h3>
                    <p style={{ fontSize: 13, color: "#475569", lineHeight: 1.55, margin: 0 }}>{a.desc}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>

          <div>
            <Reveal>
              <div style={{ textAlign: "center", maxWidth: 640, margin: "0 auto 40px" }}>
                <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#2563EB" }}>
                  Real-World Use Cases
                </span>
                <h2 className="lp-display" style={{ fontSize: 30, fontWeight: 800, margin: "8px 0 0" }}>
                  How Teams Run Outreach with LeadMail
                </h2>
              </div>
            </Reveal>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
              {USE_CASES.map((uc, i) => (
                <Reveal key={uc.title} delay={i * 50}>
                  <div className="lp-card" style={{ padding: 24, height: "100%" }}>
                    <h3 className="lp-display" style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>{uc.title}</h3>
                    <p style={{ fontSize: 13, color: "#64748B", margin: "6px 0 16px" }}>{uc.scenario}</p>
                    <ol style={{ listStyle: "none", padding: 0, margin: 0 }} className="space-y-2.5 text-sm text-slate-700">
                      {uc.steps.map((s, idx) => (
                        <li key={s} className="flex items-start gap-2.5">
                          <span
                            style={{
                              width: 20,
                              height: 20,
                              borderRadius: "50%",
                              background: "#EFF6FF",
                              color: "#2563EB",
                              fontSize: 11,
                              fontWeight: 700,
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                              marginTop: 2,
                            }}
                          >
                            {idx + 1}
                          </span>
                          <span>{s}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 8. Pricing */}
      <section id="pricing" style={{ padding: "84px 24px", borderBottom: "1px solid #E2E8F0" }}>
        <div style={{ maxWidth: 1020, margin: "0 auto" }}>
          <Reveal>
            <div style={{ textAlign: "center", maxWidth: 620, margin: "0 auto 48px" }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#2563EB" }}>
                Pricing
              </span>
              <h2 className="lp-display" style={{ fontSize: 32, fontWeight: 800, margin: "8px 0 10px" }}>
                Start Free. Scale When You’re Ready.
              </h2>
              <p style={{ color: "#475569", fontSize: 15 }}>
                Connect your Google account and start generating personalized outreach emails today.
              </p>
            </div>
          </Reveal>

          <div className="grid md:grid-cols-3 gap-6">
            <Reveal delay={0}>
              <div className="lp-card" style={{ padding: 28, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                <div>
                  <h3 className="lp-display" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Starter</h3>
                  <div className="lp-display" style={{ fontSize: 34, fontWeight: 800, marginTop: 10 }}>
                    $0 <span style={{ fontSize: 14, fontWeight: 400, color: "#64748B" }}>/ month</span>
                  </div>
                  <p style={{ fontSize: 13, color: "#64748B", marginTop: 6 }}>Ideal for trying LeadMail with your first lead list.</p>
                  <ul style={{ listStyle: "none", padding: 0, margin: "22px 0 0" }} className="space-y-2.5 text-sm text-slate-600">
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> Google Sign-In & AI Profile</li>
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> CSV & Excel Lead Import</li>
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> AI Prospect Research & Drafts</li>
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> Direct Gmail Sending</li>
                  </ul>
                </div>
                <button type="button" onClick={onSignIn} className="lp-btn-secondary" style={{ width: "100%", padding: "11px 16px", marginTop: 24, fontSize: 14 }}>
                  Get Started Free
                </button>
              </div>
            </Reveal>

            <Reveal delay={80}>
              <div
                className="lp-card"
                style={{
                  padding: 28,
                  height: "100%",
                  border: "2px solid #2563EB",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  boxShadow: "0 16px 36px -14px rgba(37, 99, 235, 0.25)",
                }}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="lp-display" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Growth</h3>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: "#EFF6FF", color: "#2563EB" }}>
                      Popular
                    </span>
                  </div>
                  <div className="lp-display" style={{ fontSize: 34, fontWeight: 800, marginTop: 10 }}>
                    $29 <span style={{ fontSize: 14, fontWeight: 400, color: "#64748B" }}>/ month</span>
                  </div>
                  <p style={{ fontSize: 13, color: "#64748B", marginTop: 6 }}>For active freelancers, founders & sales reps.</p>
                  <ul style={{ listStyle: "none", padding: 0, margin: "22px 0 0" }} className="space-y-2.5 text-sm text-slate-600">
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> Everything in Starter</li>
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> Higher daily AI research limits</li>
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> Multiple Outreach Campaigns</li>
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> Tone & Rewrite Variations</li>
                  </ul>
                </div>
                <button type="button" onClick={onSignIn} className="lp-btn-primary" style={{ width: "100%", padding: "11px 16px", marginTop: 24, fontSize: 14 }}>
                  Start Free Workspace
                </button>
              </div>
            </Reveal>

            <Reveal delay={160}>
              <div className="lp-card" style={{ padding: 28, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                <div>
                  <h3 className="lp-display" style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Agency</h3>
                  <div className="lp-display" style={{ fontSize: 34, fontWeight: 800, marginTop: 10 }}>
                    $79 <span style={{ fontSize: 14, fontWeight: 400, color: "#64748B" }}>/ month</span>
                  </div>
                  <p style={{ fontSize: 13, color: "#64748B", marginTop: 6 }}>For agencies running multi-client outbound.</p>
                  <ul style={{ listStyle: "none", padding: 0, margin: "22px 0 0" }} className="space-y-2.5 text-sm text-slate-600">
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> Everything in Growth</li>
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> Multiple Service Profiles</li>
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> Bulk Campaign Processing</li>
                    <li className="flex items-center gap-2"><CheckIcon className="w-4 h-4 text-[#2563EB]" /> Priority Support</li>
                  </ul>
                </div>
                <button type="button" onClick={onSignIn} className="lp-btn-secondary" style={{ width: "100%", padding: "11px 16px", marginTop: 24, fontSize: 14 }}>
                  Get Started Free
                </button>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 9. Coming Soon Roadmap */}
      <section style={{ padding: "64px 24px", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto" }}>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#64748B" }}>
                Roadmap · Coming Soon
              </span>
              <h2 className="lp-display" style={{ fontSize: 26, fontWeight: 800, margin: "6px 0 0" }}>
                Planned Future Capabilities
              </h2>
            </div>
            <p style={{ fontSize: 12.5, color: "#64748B", margin: 0 }}>
              Clearly separated from current features — coming in upcoming releases.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {COMING_SOON.map((c) => (
              <div key={c.title} className="lp-card" style={{ padding: 16 }}>
                <span style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", color: "#2563EB", background: "#EFF6FF", padding: "2px 8px", borderRadius: 5 }}>
                  Coming Soon
                </span>
                <h3 className="lp-display" style={{ fontSize: 14, fontWeight: 700, margin: "10px 0 4px" }}>{c.title}</h3>
                <p style={{ fontSize: 12, color: "#64748B", margin: 0 }}>{c.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 10. FAQ */}
      <section id="faq" style={{ padding: "84px 24px", borderBottom: "1px solid #E2E8F0" }}>
        <div style={{ maxWidth: 760, margin: "0 auto" }}>
          <Reveal>
            <div style={{ textAlign: "center", marginBottom: 40 }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#2563EB" }}>
                FAQ
              </span>
              <h2 className="lp-display" style={{ fontSize: 32, fontWeight: 800, margin: "8px 0 0" }}>
                Frequently Asked Questions
              </h2>
            </div>
          </Reveal>

          <div className="space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  style={{
                    border: "1px solid #E2E8F0",
                    borderRadius: 14,
                    background: "#FFFFFF",
                    overflow: "hidden",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    style={{
                      width: "100%",
                      padding: "18px 20px",
                      textAlign: "left",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 16,
                      fontWeight: 600,
                      fontSize: 14.5,
                      color: "#0F172A",
                      background: isOpen ? "#F8FAFC" : "#FFFFFF",
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    <span>{item.q}</span>
                    <span style={{ color: "#64748B", fontSize: 18, lineHeight: 1 }}>
                      {isOpen ? "−" : "+"}
                    </span>
                  </button>
                  {isOpen && (
                    <div
                      className="lp-fade-swap"
                      style={{
                        padding: "14px 20px 18px",
                        fontSize: 14,
                        color: "#475569",
                        lineHeight: 1.65,
                        borderTop: "1px solid #E2E8F0",
                      }}
                    >
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 11. Final CTA */}
      <section style={{ padding: "84px 24px", background: "#0F172A", color: "#FFFFFF" }}>
        <div style={{ maxWidth: 740, margin: "0 auto", textAlign: "center" }} className="space-y-5">
          <h2 className="lp-display" style={{ fontSize: "clamp(1.85rem, 3.5vw, 2.5rem)", fontWeight: 800, margin: 0 }}>
            Ready to Make Your Outreach Smarter?
          </h2>
          <p style={{ color: "#CBD5E1", fontSize: 16, maxWidth: 560, margin: "0 auto", lineHeight: 1.65 }}>
            Stop spending hours researching prospects and writing repetitive sales emails. Turn your existing lead lists into personalized, business-relevant outreach emails from one AI-powered workspace.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
            <button
              type="button"
              onClick={onSignIn}
              className="lp-btn-primary"
              style={{ padding: "14px 26px", fontSize: 15 }}
            >
              Start Using LeadMail
            </button>
            <button
              type="button"
              onClick={onConnectGmail}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "14px 22px",
                borderRadius: 12,
                border: "1px solid #334155",
                background: "transparent",
                color: "#E2E8F0",
                fontWeight: 600,
                fontSize: 15,
                cursor: "pointer",
              }}
            >
              <MailIcon className="w-4 h-4" />
              Connect Gmail & Start
            </button>
          </div>
          <p style={{ fontSize: 12.5, color: "#94A3B8", margin: 0 }}>
            No coding required. Connect your Google account and get started.
          </p>
        </div>
      </section>

      {/* 12. Footer */}
      <footer style={{ background: "#FFFFFF", borderTop: "1px solid #E2E8F0", padding: "48px 24px" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto" }} className="grid grid-cols-2 md:grid-cols-5 gap-8 text-sm">
          <div className="col-span-2 md:col-span-1 space-y-3">
            <div className="flex items-center gap-2">
              <LogoMark className="w-6 h-6 text-[#2563EB]" />
              <span className="lp-display font-bold text-base">LeadMail</span>
            </div>
            <p style={{ fontSize: 12.5, color: "#64748B", lineHeight: 1.6 }}>
              Research. Personalize. Send. Turn lead lists into business conversations.
            </p>
          </div>

          <div>
            <div style={{ fontWeight: 700, marginBottom: 10 }}>Product</div>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }} className="space-y-2 text-xs text-slate-600">
              <li><a href="#features" className="no-underline text-slate-600">Features</a></li>
              <li><a href="#pricing" className="no-underline text-slate-600">Pricing</a></li>
              <li><a href="#how-it-works" className="no-underline text-slate-600">How It Works</a></li>
            </ul>
          </div>

          <div>
            <div style={{ fontWeight: 700, marginBottom: 10 }}>Resources</div>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }} className="space-y-2 text-xs text-slate-600">
              <li><a href="#demo" className="no-underline text-slate-600">Live Demo</a></li>
              <li><a href="#use-cases" className="no-underline text-slate-600">Use Cases</a></li>
              <li><a href="#faq" className="no-underline text-slate-600">FAQ</a></li>
            </ul>
          </div>

          <div>
            <div style={{ fontWeight: 700, marginBottom: 10 }}>Account</div>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }} className="space-y-2 text-xs text-slate-600">
              <li>
                <button type="button" onClick={onSignIn} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "#475569", fontSize: 12 }}>
                  Google Sign-In
                </button>
              </li>
              <li>
                <button type="button" onClick={onConnectGmail} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "#475569", fontSize: 12 }}>
                  Connect Gmail
                </button>
              </li>
            </ul>
          </div>

          <div>
            <div style={{ fontWeight: 700, marginBottom: 10 }}>Legal</div>
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }} className="space-y-2 text-xs text-slate-600">
              <li><span>Privacy Policy</span></li>
              <li><span>Terms of Service</span></li>
              <li><span>Data Deletion Policy</span></li>
            </ul>
          </div>
        </div>

        <div
          style={{
            maxWidth: 1200,
            margin: "36px auto 0",
            paddingTop: 20,
            borderTop: "1px solid #E2E8F0",
            fontSize: 12,
            color: "#94A3B8",
          }}
          className="flex flex-col sm:flex-row items-center justify-between gap-3"
        >
          <span>© {new Date().getFullYear()} LeadMail. All rights reserved.</span>
          <span>AI-Powered Personalized Email Outreach Workspace</span>
        </div>
      </footer>
    </div>
  );
}
