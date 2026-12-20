import { NextResponse } from "next/server";
import {
  getEligibleFollowups,
  getFollowupSettings,
  saveFollowupSettings,
} from "../../../lib/conversations";
import { requireAuth } from "../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const includeNotDue = request.nextUrl.searchParams.get("all") === "1";
    const data = await getEligibleFollowups(auth.session.sub, { includeNotDue });
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to load follow-ups." },
      { status: err.status || 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
    }

    const settings = await saveFollowupSettings(auth.session.sub, body);
    return NextResponse.json({ ok: true, settings });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to save follow-up settings." },
      { status: err.status || 500 }
    );
  }
}
