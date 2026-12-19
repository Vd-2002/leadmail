import { NextResponse } from "next/server";
import { getUserBySub } from "../../../../lib/db";
import { getGmailConnectionSummary } from "../../../../lib/oauth";
import { getSession } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({
        authenticated: false,
        user: null,
        csrfToken: null,
        gmail: {
          connected: false,
          status: "disconnected",
          email: "",
          needsReconnect: false,
          lastError: "",
        },
      });
    }

    const [gmail, dbUser] = await Promise.all([
      getGmailConnectionSummary(session.sub),
      getUserBySub(session.sub),
    ]);
    return NextResponse.json({
      authenticated: true,
      user: {
        sub: session.sub,
        email: session.email,
        name: dbUser?.name || session.name,
        avatarUrl: dbUser?.avatarUrl || "",
        onboardingCompleted: Boolean(dbUser?.onboardingCompleted),
        createdAt: dbUser?.createdAt || null,
        lastLoginAt: dbUser?.lastLoginAt || null,
      },
      csrfToken: session.csrfToken,
      gmail,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to read session." },
      { status: 500 }
    );
  }
}
