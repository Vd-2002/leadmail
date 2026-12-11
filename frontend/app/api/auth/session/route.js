import { NextResponse } from "next/server";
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

    const gmail = await getGmailConnectionSummary(session.sub);
    return NextResponse.json({
      authenticated: true,
      user: {
        sub: session.sub,
        email: session.email,
        name: session.name,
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
