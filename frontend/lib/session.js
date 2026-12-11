import crypto from "crypto";
import { NextResponse } from "next/server.js";
import {
  constantTimeEquals,
  deriveCsrfToken,
  signSessionCookie,
  verifySessionCookie,
} from "./crypto.js";
import { getRedis, keys } from "./redis.js";

export const SESSION_COOKIE_NAME = "leadmail_session";
export const OAUTH_COOKIE_NAME = "leadmail_oauth_state";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

export function isHttpsRequest(request) {
  const forwarded = (request.headers.get("x-forwarded-proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (forwarded) return forwarded === "https";
  if (process.env.NODE_ENV === "production") return true;
  return request.nextUrl?.protocol === "https:";
}

export function cookieOptions(request, maxAge) {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(request),
    path: "/",
    maxAge,
  };
}

export async function createUserSession({ sub, email, name }) {
  const sid = crypto.randomBytes(24).toString("base64url");
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_SECONDS * 1000;

  const redis = getRedis();
  await redis.set(
    keys.session(sid),
    { sub, email, name: name || "", createdAt: now, expiresAt },
    { ex: SESSION_TTL_SECONDS }
  );

  const cookieValue = signSessionCookie({ sid, sub, exp: expiresAt });
  const csrfToken = deriveCsrfToken(sid);
  return { sid, cookieValue, csrfToken, expiresAt };
}

export async function getSession(request) {
  const rawCookie = request.cookies?.get(SESSION_COOKIE_NAME)?.value;
  if (!rawCookie) return null;

  const parsed = verifySessionCookie(rawCookie);
  if (!parsed) return null;

  const redis = getRedis();
  const stored = await redis.get(keys.session(parsed.sid));
  if (!stored || stored.sub !== parsed.sub) return null;
  if (stored.expiresAt && Date.now() > Number(stored.expiresAt)) {
    await redis.del(keys.session(parsed.sid));
    return null;
  }

  return {
    sid: parsed.sid,
    sub: stored.sub,
    email: stored.email,
    name: stored.name || "",
    expiresAt: stored.expiresAt,
    csrfToken: deriveCsrfToken(parsed.sid),
  };
}

export async function destroySession(sid) {
  if (!sid) return;
  const redis = getRedis();
  await redis.del(keys.session(sid));
}

export function validateSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-CORS / curl / same-origin fallback

  const allowed = new Set();
  if (request.nextUrl?.origin) allowed.add(request.nextUrl.origin);
  const host = request.headers.get("host");
  if (host) {
    allowed.add(`https://${host}`);
    allowed.add(`http://${host}`);
  }
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  if (appUrl) allowed.add(appUrl);

  return allowed.has(origin.replace(/\/$/, ""));
}

export async function requireAuth(request, { checkCsrf = false } = {}) {
  const session = await getSession(request);
  if (!session) {
    return {
      error: NextResponse.json(
        { detail: "Not signed in. Connect your Gmail account to continue." },
        { status: 401 }
      ),
    };
  }

  if (checkCsrf) {
    if (!validateSameOrigin(request)) {
      return {
        error: NextResponse.json(
          { detail: "Cross-origin request blocked (CSRF protection)." },
          { status: 403 }
        ),
      };
    }
    const headerToken = request.headers.get("x-csrf-token") || "";
    if (!headerToken || !constantTimeEquals(headerToken, session.csrfToken)) {
      return {
        error: NextResponse.json(
          { detail: "Invalid or missing CSRF token. Refresh the page and try again." },
          { status: 403 }
        ),
      };
    }
  }

  return { session };
}
