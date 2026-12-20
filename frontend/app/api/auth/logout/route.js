import { NextResponse } from "next/server";
import {
  OAUTH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  clearCookie,
  destroySession,
  getSession,
  validateSameOrigin,
} from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    if (!validateSameOrigin(request)) {
      return NextResponse.json(
        { detail: "Cross-origin logout request blocked." },
        { status: 403 }
      );
    }

    const existing = await getSession(request);
    if (existing?.sid) {
      await destroySession(existing.sid);
    }

    // Always clear session and OAuth state cookies with matching options.
    // Never deletes the user account, imported companies, or generated emails.
    const res = NextResponse.json({ ok: true });
    clearCookie(res, SESSION_COOKIE_NAME, request);
    clearCookie(res, OAUTH_COOKIE_NAME, request);
    return res;
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Logout failed." },
      { status: 500 }
    );
  }
}
