import { NextResponse } from "next/server";
import { startGoogleOAuth } from "../../../../lib/oauth";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "../../../../lib/rate-limit";
import { OAUTH_COOKIE_NAME, cookieOptions } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`oauth_start:ip:${ip}`, {
      limit: 30,
      windowSeconds: 900,
    });
    if (!rl.allowed) {
      return rateLimitResponse(
        "Too many Google sign-in attempts. Please wait a few minutes and try again.",
        rl.retryAfter
      );
    }

    const mode = request.nextUrl.searchParams.get("mode") || "redirect";
    const returnTab = request.nextUrl.searchParams.get("tab") || "workspace";
    const intent = request.nextUrl.searchParams.get("intent") === "gmail" ? "gmail" : "login";
    const { authUrl, oauthCookieValue } = await startGoogleOAuth({
      forceConsent: intent === "gmail",
      returnTab,
      intent,
    });

    const response =
      mode === "json"
        ? NextResponse.json({ authorizationUrl: authUrl })
        : NextResponse.redirect(authUrl, { status: 302 });

    response.cookies.set(
      OAUTH_COOKIE_NAME,
      oauthCookieValue,
      cookieOptions(request, 600)
    );
    return response;
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Could not start Google OAuth." },
      { status: 500 }
    );
  }
}
