"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { DashboardContext } from "./DashboardContext";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/dashboard/sent", label: "Sent Emails", icon: "send" },
  { href: "/dashboard/followups", label: "Follow-up Emails", icon: "schedule_send" },
  { href: "/dashboard/campaigns", label: "Campaigns", icon: "campaign" },
  { href: "/dashboard/gmail", label: "Gmail Connection", icon: "mail" },
  { href: "/dashboard/settings", label: "Settings", icon: "settings" },
];

export default function DashboardLayout({ children }) {
  const pathname = usePathname();
  const router = useRouter();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [gmailStatus, setGmailStatus] = useState({
    connected: false,
    status: "disconnected",
    email: "",
    needsReconnect: false,
    lastError: "",
  });
  const [usage, setUsage] = useState({ sentToday: 0, dailyLimit: 250 });
  const [suppressed, setSuppressed] = useState([]);
  const [senderSettings, setSenderSettings] = useState({});

  const refreshAccountState = useCallback(async () => {
    try {
      const sesRes = await fetch("/api/auth/session", { credentials: "include" });
      if (!sesRes.ok) {
        setSessionLoaded(true);
        return;
      }
      const ses = await sesRes.json();
      setAuthenticated(Boolean(ses.authenticated));
      setUser(ses.user || null);
      setCsrfToken(ses.csrfToken || "");
      if (ses.gmail) setGmailStatus(ses.gmail);

      if (ses.authenticated) {
        const [connRes, setRes, statusRes] = await Promise.all([
          fetch("/api/email/connection", { credentials: "include" }),
          fetch("/api/settings", { credentials: "include" }),
          fetch("/api/email/status", { credentials: "include" }),
        ]);
        if (connRes.ok) {
          const conn = await connRes.json();
          setGmailStatus({
            connected: Boolean(conn.connected),
            status: conn.status || "disconnected",
            email: conn.email || "",
            needsReconnect: Boolean(conn.needsReconnect),
            lastError: conn.lastError || "",
          });
          if (conn.usage) setUsage(conn.usage);
        }
        if (setRes.ok) {
          setSenderSettings(await setRes.json());
        }
        if (statusRes.ok) {
          const st = await statusRes.json();
          if (st.usage) setUsage(st.usage);
          if (Array.isArray(st.suppressed)) setSuppressed(st.suppressed);
        }
      }
    } catch {
      // Handled gracefully
    } finally {
      setSessionLoaded(true);
    }
  }, []);

  useEffect(() => {
    refreshAccountState();
  }, [refreshAccountState]);

  useEffect(() => {
    if (sessionLoaded && !authenticated) {
      router.replace("/login");
    }
  }, [sessionLoaded, authenticated, router]);

  async function handleLogout() {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
        credentials: "include",
      });
    } catch {
      // Ignore
    }
    window.location.assign("/landing");
  }

  async function connectGmail() {
    const r = await fetch(`/api/auth/google?mode=json&intent=gmail&tab=gmail`, {
      credentials: "include",
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.authorizationUrl) {
      window.location.assign(j.authorizationUrl);
    }
  }

  async function disconnectGmail() {
    const r = await fetch("/api/auth/disconnect", {
      method: "POST",
      headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
      credentials: "include",
    });
    if (r.ok) {
      await refreshAccountState();
    }
  }

  if (!sessionLoaded || !authenticated) {
    return (
      <div className="min-h-screen w-full bg-light-surface flex items-center justify-center text-light-on-surface font-body">
        <div className="flex items-center gap-2.5 text-sm font-medium text-light-on-surface-variant">
          <span className="material-symbols-outlined text-[20px] text-light-primary animate-spin">
            progress_activity
          </span>
          <span>Loading MailCompass…</span>
        </div>
      </div>
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.href === pathname) || NAV_ITEMS[0];

  return (
    <DashboardContext.Provider
      value={{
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
      }}
    >
      <div className="min-h-screen w-full flex bg-light-surface text-light-on-surface font-body">
        {/* Mobile Backdrop */}
        {mobileOpen && (
          <div
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 z-30 bg-brand-navy/40 md:hidden"
          />
        )}

        {/* Collapsible Fixed/Sticky Sidebar */}
        <aside
          style={{
            width: collapsed ? 74 : 248,
            transition: "width 200ms cubic-bezier(0.2, 0, 0, 1)",
          }}
          className={`fixed top-0 left-0 z-40 h-screen bg-light-surface-container-lowest border-r border-light-outline-variant flex flex-col justify-between shrink-0 ${
            mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
          }`}
        >
          <div>
            {/* Sidebar Brand & Collapse Toggle */}
            <div className="h-16 px-4 border-b border-light-outline-variant flex items-center justify-between gap-2">
              <Link
                href="/dashboard"
                className="flex items-center gap-2.5 no-underline overflow-hidden"
              >
                <img
                  src="/media/mailcompass-logo.png"
                  alt="MailCompass"
                  className={collapsed ? "h-7 w-7 object-cover object-left" : "h-8 w-auto object-contain"}
                />
              </Link>
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                className="hidden md:inline-flex items-center justify-center w-8 h-8 rounded bg-light-surface-container-low hover:bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {collapsed ? "chevron_right" : "chevron_left"}
                </span>
              </button>
            </div>

            {/* Sidebar Links */}
            <nav aria-label="Dashboard navigation" className="p-3 flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    title={collapsed ? item.label : undefined}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded font-label text-label-lg no-underline transition-colors duration-state-change ${
                      active
                        ? "bg-light-primary text-light-on-primary"
                        : "text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px] shrink-0">
                      {item.icon}
                    </span>
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Sidebar Footer: User & Sign Out */}
          <div className="p-3 border-t border-light-outline-variant flex flex-col gap-2">
            {!collapsed && (
              <div className="px-2 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant">
                <p className="font-title text-label-md text-light-on-surface truncate m-0">
                  {user?.name || "MailCompass User"}
                </p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant truncate m-0">
                  {user?.email}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={handleLogout}
              title={collapsed ? "Sign out" : undefined}
              className="w-full flex items-center gap-3 px-3 py-2 rounded bg-transparent hover:bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface font-label text-label-lg border-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px] shrink-0">logout</span>
              {!collapsed && <span>Sign out</span>}
            </button>
          </div>
        </aside>

        {/* Full-Width Content Shell */}
        <div
          style={{
            transition: "padding-left 200ms cubic-bezier(0.2, 0, 0, 1)",
          }}
          className={`flex-1 min-w-0 flex flex-col w-full ${
            collapsed ? "md:pl-[74px]" : "md:pl-[248px]"
          }`}
        >
          <header className="sticky top-0 z-20 h-16 px-4 md:px-6 bg-light-surface-container-lowest border-b border-light-outline-variant flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open menu"
                className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">menu</span>
              </button>
              <h2 className="font-display text-headline-sm text-light-on-surface m-0">
                {currentNav.label}
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/dashboard/gmail"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-label text-label-sm no-underline hover:bg-light-surface-container"
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    background: gmailStatus?.connected ? "#15803D" : "#B45309",
                  }}
                />
                <span>
                  {gmailStatus?.connected
                    ? `Gmail: ${gmailStatus.email}`
                    : "Gmail: Not connected"}
                </span>
              </Link>
            </div>
          </header>

          <main className="flex-1 w-full p-4 md:p-6">{children}</main>
        </div>
      </div>
    </DashboardContext.Provider>
  );
}
