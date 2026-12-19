import { NextResponse } from "next/server";
import { completeGoogleOAuth } from "../../../../../lib/oauth";
import {
  OAUTH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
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
      `${baseUrl}/dashboard/gmail?gmail_error=${encodeURIComponent(reason)}`,
      { status: 302 }
    );
    res.cookies.delete(OAUTH_COOKIE_NAME);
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

    const destPath =
      result.returnTab === "gmail" || result.gmailWarning
        ? "/dashboard/gmail"
        : result.returnTab === "settings"
          ? "/dashboard/settings"
          : "/dashboard";
    const extraQuery = result.gmailWarning
      ? `?gmail_error=${encodeURIComponent(result.gmailWarning)}`
      : result.returnTab === "gmail"
        ? "?gmail=connected"
        : "";
    const res = NextResponse.redirect(
      `${baseUrl}${destPath}${extraQuery}`,
      { status: 302 }
    );
    res.cookies.delete(OAUTH_COOKIE_NAME);
    res.cookies.set(
      SESSION_COOKIE_NAME,
      result.cookieValue,
      cookieOptions(request, SESSION_TTL_SECONDS)
    );
    return res;
  } catch (err) {
    return redirectError(err.code || "server_error");
  }
}
