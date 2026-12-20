import { NextResponse } from "next/server";
import {
  addSuppression,
  listSuppressed,
  processUnsubscribeToken,
  removeSuppression,
} from "../../../lib/gmail";
import { requireAuth } from "../../../lib/session";

export const dynamic = "force-dynamic";

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Public one-click unsubscribe link for email recipients
export async function GET(request) {
  const token = request.nextUrl.searchParams.get("token") || "";
  try {
    const record = await processUnsubscribeToken(token);
    if (!record) {
      return new NextResponse(
        "<html><body style='font-family:sans-serif;padding:40px;max-width:520px;margin:auto'><h2>Unsubscribe link expired</h2><p>This unsubscribe link is invalid or has already expired.</p></body></html>",
        { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }
    const safeEmail = escapeHtml(record.email);
    return new NextResponse(
      `<html><body style='font-family:sans-serif;padding:40px;max-width:520px;margin:auto'><h2>Unsubscribed</h2><p><strong>${safeEmail}</strong> has been added to the suppression list and will not receive further outreach from this sender.</p></body></html>`,
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  } catch {
    return new NextResponse("Unsubscribe error", { status: 500 });
  }
}

// Authenticated suppression list additions (or RFC 8058 one-click POST with ?token=)
export async function POST(request) {
  const token = request.nextUrl.searchParams.get("token");
  if (token) {
    const record = await processUnsubscribeToken(token);
    if (!record) {
      return NextResponse.json({ detail: "Invalid unsubscribe token." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, email: record.email });
  }

  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => null);
    const email = await addSuppression(
      auth.session.sub,
      body?.email || "",
      body?.reason || "manual"
    );
    const suppressed = await listSuppressed(auth.session.sub);
    return NextResponse.json({ ok: true, email, suppressed });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Could not add suppression record." },
      { status: err.status || 400 }
    );
  }
}

export async function DELETE(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => null);
    const email = await removeSuppression(auth.session.sub, body?.email || "");
    const suppressed = await listSuppressed(auth.session.sub);
    return NextResponse.json({ ok: true, email, suppressed });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Could not remove suppression record." },
      { status: err.status || 400 }
    );
  }
}
