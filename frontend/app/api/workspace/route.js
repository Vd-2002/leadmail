import { NextResponse } from "next/server";
import {
  clearUserWorkspace,
  getUserWorkspace,
  saveUserWorkspace,
} from "../../../lib/db";
import { requireAuth } from "../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const workspace = await getUserWorkspace(auth.session.sub);
    return NextResponse.json(
      workspace || {
        fileName: "",
        leads: [],
        stats: null,
        emails: {},
        sentIds: {},
      }
    );
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to load saved workspace." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ detail: "Invalid workspace payload." }, { status: 400 });
    }

    const result = await saveUserWorkspace(auth.session.sub, {
      fileName: body.fileName || "",
      leads: Array.isArray(body.leads) ? body.leads : [],
      stats: body.stats || null,
      emails: body.emails && typeof body.emails === "object" ? body.emails : {},
      sentIds: body.sentIds && typeof body.sentIds === "object" ? body.sentIds : {},
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to save workspace." },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    await clearUserWorkspace(auth.session.sub);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to clear workspace." },
      { status: 500 }
    );
  }
}
