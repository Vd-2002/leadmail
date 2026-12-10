"use client";
import { useEffect, useState } from "react";
import { GoogleIcon, SpinnerIcon } from "./Icons";

export default function AuthGate({ onAuthenticated, initialError = "" }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [err, setErr] = useState(initialError);

  useEffect(() => {
    if (initialError) setErr(initialError);
  }, [initialError]);

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
    const payload =
      mode === "register"
        ? { email, password, name }
        : { email, password };

    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const raw = await r.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        data = { detail: raw || `Request failed (${r.status})` };
      }
      if (!r.ok) {
        setErr(data.detail || "Authentication failed.");
        setBusy(false);
        return;
      }
      onAuthenticated(data.user);
    } catch {
      setErr("Could not reach the backend server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleContinue() {
    setGoogleBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/auth/google/login?mode=json", {
        credentials: "include",
      });
      const raw = await r.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        data = { detail: raw || `Request failed (${r.status})` };
      }
      if (!r.ok || !data.authorization_url) {
        setErr(data.detail || "Could not start Google Sign-In. Please try again.");
        setGoogleBusy(false);
        return;
      }
      window.location.assign(data.authorization_url);
    } catch {
      setErr("Could not reach the backend server. Please try again.");
      setGoogleBusy(false);
    }
  }

  return (
    <div className="import-wrap">
      <section className="import-card">
        <h1 className="import-title">
          {mode === "login" ? "Sign in to LeadMail" : "Create your LeadMail account"}
        </h1>
        <p className="import-sub">
          Sign in to manage your lead lists, connect your own Gmail account, and send
          personalized outreach.
        </p>

        {err && (
          <div className="alert-bar" role="alert">
            <span>{err}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === "register" && (
            <div className="field">
              <label htmlFor="auth-name">Full Name</label>
              <input
                id="auth-name"
                type="text"
                className="input"
                placeholder="e.g. Sarah Jenkins"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">Email Address</label>
            <input
              id="auth-email"
              type="email"
              required
              className="input"
              placeholder="you@company.com"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">
              Password{" "}
              {mode === "register" && <span>Minimum 8 characters</span>}
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={mode === "register" ? 8 : undefined}
              className="input"
              placeholder="Enter your password"
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%", marginTop: 6 }}
            disabled={busy || googleBusy}
          >
            {busy ? (
              <>
                <SpinnerIcon size={14} />
                {mode === "login" ? "Signing in…" : "Creating account…"}
              </>
            ) : mode === "login" ? (
              "Sign in"
            ) : (
              "Create account"
            )}
          </button>
        </form>

        <div className="auth-divider" aria-hidden="true">
          <span>OR</span>
        </div>

        <button
          type="button"
          className="btn btn-google"
          disabled={busy || googleBusy}
          onClick={handleGoogleContinue}
        >
          {googleBusy ? (
            <>
              <SpinnerIcon size={15} />
              Redirecting to Google…
            </>
          ) : (
            <>
              <GoogleIcon size={18} />
              Continue with Google
            </>
          )}
        </button>

        <div className="import-footer" style={{ marginTop: 20 }}>
          <span>
            {mode === "login" ? "New to LeadMail?" : "Already have an account?"}
          </span>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setErr("");
              setMode(mode === "login" ? "register" : "login");
            }}
          >
            {mode === "login" ? "Create an account" : "Sign in instead"}
          </button>
        </div>
      </section>
    </div>
  );
}
