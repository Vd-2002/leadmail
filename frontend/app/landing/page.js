"use client";
import LandingPage from "../components/LandingPage";

export default function LandingPreviewPage() {
  function startOAuth(intent) {
    window.location.assign(`/api/auth/google?intent=${intent}&tab=workspace`);
  }

  return (
    <LandingPage
      onSignIn={() => startOAuth("login")}
      onConnectGmail={() => startOAuth("gmail")}
    />
  );
}
