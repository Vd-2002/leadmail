"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import LandingPage from "./components/LandingPage";

export default function Home() {
  const router = useRouter();
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : { authenticated: false }))
      .then((ses) => {
        if (!active) return;
        const isAuth = Boolean(ses?.authenticated);
        setAuthenticated(isAuth);
        setSessionLoaded(true);
        if (isAuth) {
          router.replace("/dashboard");
        }
      })
      .catch(() => {
        if (active) setSessionLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [router]);

  if (!sessionLoaded || authenticated) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center text-light-on-surface font-body">
        <div className="flex items-center gap-2.5 text-sm font-medium text-light-on-surface-variant">
          <span className="material-symbols-outlined text-[20px] text-light-primary animate-spin">
            progress_activity
          </span>
          <span>Loading MailCompass…</span>
        </div>
      </div>
    );
  }

  return (
    <LandingPage
      onSignIn={() => window.location.assign("/api/auth/google?intent=login&tab=dashboard")}
    />
  );
}
