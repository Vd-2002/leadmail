import { NextResponse } from "next/server";
import { registerWithPassword, verifyPasswordLogin } from "../../../../lib/db";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  cookieOptions,
  createUserSession,
} from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const mode = body?.mode === "register" ? "register" : "login";
    const email = String(body?.email || "").trim();
    const password = String(body?.password || "");
    const name = String(body?.name || "").trim();

    let user;
    if (mode === "register") {
      const created = await registerWithPassword({ email, password, name });
      user = created.user;
    } else {
      user = await verifyPasswordLogin({ email, password });
    }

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
