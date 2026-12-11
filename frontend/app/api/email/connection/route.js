import { NextResponse } from "next/server";
import { getDailyUsage } from "../../../../lib/gmail";
import {
  getGmailConnectionSummary,
  getValidAccessToken,
} from "../../../../lib/oauth";
import { getSession } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({
        authenticated: false,
        connected: false,
        status: "disconnected",
        email: "",
        needsReconnect: false,
        lastError: "",
        usage: null,
      });
    }

    const verify = request.nextUrl.searchParams.get("verify") === "1";
    if (verify) {
      try {
        await getValidAccessToken(session.sub, { forceRefresh: true });
      } catch (err) {
        const summary = await getGmailConnectionSummary(session.sub);
        return NextResponse.json(
          {
            authenticated: true,
            ...summary,
            detail: err.message,
          },
          { status: err.status || 401 }
        );
      }
    }

    const [summary, usage] = await Promise.all([
      getGmailConnectionSummary(session.sub),
      getDailyUsage(session.sub),
    ]);

    return NextResponse.json({
      authenticated: true,
      ...summary,
      usage,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Could not check Gmail connection." },
      { status: 500 }
    );
  }
}
