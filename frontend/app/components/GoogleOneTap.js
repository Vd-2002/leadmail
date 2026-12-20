"use client";
import { useEffect } from "react";

export default function GoogleOneTap({ onSuccess }) {
  useEffect(() => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId || typeof window === "undefined") return;

    const handleCredentialResponse = async (response) => {
      if (!response?.credential) return;
      try {
        const res = await fetch("/api/auth/google/onetap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ credential: response.credential }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          if (onSuccess) {
            onSuccess(data);
          } else {
            window.location.assign(data.redirectTo || "/?tab=workspace");
          }
        }
      } catch {
        // Ignore silent One Tap errors
      }
    };

    const initGsi = () => {
      if (!window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleCredentialResponse,
        auto_select: false,
        cancel_on_tap_outside: true,
      });
      window.google.accounts.id.prompt();
    };

    if (window.google?.accounts?.id) {
      initGsi();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    document.head.appendChild(script);
  }, [onSuccess]);

  return null;
}
