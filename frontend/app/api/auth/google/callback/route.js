import { NextResponse } from "next/server";
import { completeGoogleOAuth } from "../../../../../lib/oauth";
import {
  OAUTH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  clearCookie,
  cookieOptions,
} from "../../../../../lib/session";

export const dynamic = "force-dynamic";

function resolveAppBaseUrl(request) {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  if (configured) return configured;
  return request.nextUrl.origin;
}

export async function GET(request) {
  const baseUrl = resolveAppBaseUrl(request);
  const error = request.nextUrl.searchParams.get("error");
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const oauthCookieValue = request.cookies.get(OAUTH_COOKIE_NAME)?.value || "";

  const redirectError = (reason) => {
    const res = NextResponse.redirect(
      `${baseUrl}/?auth_error=${encodeURIComponent(reason)}`,
      { status: 302 }
    );
    clearCookie(res, OAUTH_COOKIE_NAME, request);
    return res;
  };

  if (error) {
    return redirectError(error === "access_denied" ? "cancelled" : "oauth_failed");
  }

  try {
    const result = await completeGoogleOAuth({
      code,
      state,
      oauthCookieValue,
    });

    const targetTab = encodeURIComponent(
      result.returnTab === "settings" || result.gmailWarning
        ? "settings"
        : "workspace"
    );
    const extraQuery = result.gmailWarning
      ? `&gmail_error=${encodeURIComponent(result.gmailWarning)}`
      : result.intent === "gmail" && result.gmailConnected
      ? "&gmail=connected"
      : "";
    const res = NextResponse.redirect(
      `${baseUrl}/?tab=${targetTab}${extraQuery}`,
      { status: 302 }
    );
    clearCookie(res, OAUTH_COOKIE_NAME, request);
    res.cookies.set(
      SESSION_COOKIE_NAME,
      result.cookieValue,
      cookieOptions(request, SESSION_TTL_SECONDS)
    );
    return res;
  } catch (err) {
    console.error("[MailCompass OAuth] Callback failed:", err.code || err.message);
    return redirectError(err.code || "server_error");
  }
}
