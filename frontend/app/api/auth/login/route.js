import { NextResponse } from "next/server";
import { sha256Hex } from "../../../../lib/crypto";
import { registerWithPassword, verifyPasswordLogin } from "../../../../lib/db";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
  resetRateLimit,
} from "../../../../lib/rate-limit";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  cookieOptions,
  createUserSession,
} from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const ipCheck = await checkRateLimit(`login:ip:${ip}`, {
      limit: 10,
      windowSeconds: 900, // 15 minutes
    });
    if (!ipCheck.allowed) {
      return rateLimitResponse(
        "Too many login attempts from this IP. Please try again later.",
        ipCheck.retryAfter
      );
    }

    const body = await request.json().catch(() => ({}));
    const mode = body?.mode === "register" ? "register" : "login";
    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");
    const name = String(body?.name || "").trim();

    const emailKey = email ? `login:email:${sha256Hex(email).slice(0, 24)}` : "";
    if (emailKey) {
      const emailCheck = await checkRateLimit(emailKey, {
        limit: 5,
        windowSeconds: 900, // 15 minutes
      });
      if (!emailCheck.allowed) {
        return rateLimitResponse(
          "Too many login attempts for this email. Please wait 15 minutes before trying again.",
          emailCheck.retryAfter
        );
      }
    }

    let user;
    if (mode === "register") {
      const created = await registerWithPassword({ email, password, name });
      user = created.user;
    } else {
      user = await verifyPasswordLogin({ email, password });
    }

    // Clear per-email failure counter on successful authentication
    if (emailKey) await resetRateLimit(emailKey);

    const session = await createUserSession({
      sub: user.sub,
      email: user.email,
      name: user.name,
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        sub: user.sub,
        email: user.email,
        name: user.name,
        onboardingCompleted: Boolean(user.onboardingCompleted),
      },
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
      { detail: err.message || "Authentication failed." },
      { status: err.status || 500 }
    );
  }
}
