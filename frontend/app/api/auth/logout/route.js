import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  destroySession,
  getSession,
  requireAuth,
} from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const existing = await getSession(request);
    if (existing) {
      const auth = await requireAuth(request, { checkCsrf: true });
      if (auth.error) return auth.error;
      await destroySession(existing.sid);
    }

    const res = NextResponse.json({ ok: true });
    res.cookies.delete(SESSION_COOKIE_NAME);
    return res;
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Logout failed." },
      { status: 500 }
    );
  }
}
