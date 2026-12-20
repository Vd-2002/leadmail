import crypto from "crypto";
import { NextResponse } from "next/server.js";
import {
  constantTimeEquals,
  deriveCsrfToken,
  signSessionCookie,
  verifySessionCookie,
} from "./crypto.js";
import {
  createSessionRecord,
  deleteSessionRecord,
  getSessionRecord,
} from "./db.js";

export const SESSION_COOKIE_NAME = "mailcompass_session";
export const OAUTH_COOKIE_NAME = "mailcompass_oauth_state";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

export function isHttpsRequest(request) {
  const forwarded = (request.headers.get("x-forwarded-proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (forwarded) return forwarded === "https";
  const host = (request.headers.get("host") || "").toLowerCase();
  const isLocalHost =
    host.startsWith("localhost") ||
    host.startsWith("127.0.0.1") ||
    host.startsWith("[::1]");
  if (isLocalHost) return request.nextUrl?.protocol === "https:";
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

export function clearCookie(response, name, request) {
  response.cookies.set(name, "", {
    ...cookieOptions(request, 0),
    expires: new Date(0),
  });
}

export async function createUserSession({ sub, email, name }) {
  const sid = crypto.randomBytes(24).toString("base64url");
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_SECONDS * 1000;

  await createSessionRecord({
    sid,
    sub,
    email,
    name: name || "",
    createdAt: now,
    expiresAt,
  });

  const cookieValue = signSessionCookie({ sid, sub, exp: expiresAt });
  const csrfToken = deriveCsrfToken(sid);
  return { sid, cookieValue, csrfToken, expiresAt };
}

export async function getSession(request) {
  const rawCookie = request.cookies?.get(SESSION_COOKIE_NAME)?.value;
  if (!rawCookie) return null;

  const parsed = verifySessionCookie(rawCookie);
  if (!parsed) return null;

  const stored = await getSessionRecord(parsed.sid);
  if (!stored || stored.sub !== parsed.sub) return null;
  if (stored.expiresAt && Date.now() > Number(stored.expiresAt)) {
    await deleteSessionRecord(parsed.sid);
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
  await deleteSessionRecord(sid);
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
