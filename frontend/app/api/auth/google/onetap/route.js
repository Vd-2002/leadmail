import { NextResponse } from "next/server";
import { OAuth2Client } from "google-auth-library";
import { upsertUser } from "../../../../../lib/db";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "../../../../../lib/rate-limit";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  cookieOptions,
  createUserSession,
} from "../../../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`onetap:ip:${ip}`, {
      limit: 20,
      windowSeconds: 900,
    });
    if (!rl.allowed) {
      return rateLimitResponse(
        "Too many sign-in attempts. Please try again later.",
        rl.retryAfter
      );
    }

    const body = await request.json().catch(() => ({}));
    const credential = String(body?.credential || "").trim();
    if (!credential) {
      return NextResponse.json(
        { detail: "Missing Google credential token." },
        { status: 400 }
      );
    }

    const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
    if (!clientId) {
      return NextResponse.json(
        { detail: "Google OAuth is not configured." },
        { status: 500 }
      );
    }

    const oauthClient = new OAuth2Client(clientId);
    const ticket = await oauthClient.verifyIdToken({
      idToken: credential,
      audience: clientId,
    });
    const payload = ticket.getPayload();

    const sub = String(payload?.sub || "").trim();
    const email = String(payload?.email || "").trim().toLowerCase();
    const name = String(payload?.name || "").trim();
    const avatarUrl = String(payload?.picture || "").trim();
    const emailVerified = Boolean(payload?.email_verified);

    if (!sub || !email || !emailVerified) {
      return NextResponse.json(
        { detail: "Verified Google account identity could not be confirmed." },
        { status: 401 }
      );
    }

    const { user, isNewUser } = await upsertUser({ sub, email, name, avatarUrl });
    const effectiveSub = user?.sub || sub;
    const session = await createUserSession({
      sub: effectiveSub,
      email: user?.email || email,
      name: name || user?.name || "",
    });

    const res = NextResponse.json({
      ok: true,
      isNewUser,
      redirectTo: "/?tab=workspace",
    });

    res.cookies.set(
      SESSION_COOKIE_NAME,
      session.cookieValue,
      cookieOptions(request, SESSION_TTL_SECONDS)
    );
    return res;
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Google One Tap sign-in failed." },
      { status: 401 }
    );
  }
}
