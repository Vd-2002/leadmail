import { NextResponse } from "next/server";
import { sendSingleEmail } from "../../../../lib/gmail";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

function resolveAppOrigin(request) {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  return configured || request.nextUrl.origin;
}

export async function POST(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ detail: "Invalid JSON request body." }, { status: 400 });
    }

    const result = await sendSingleEmail({
      sub: auth.session.sub,
      to: body.to,
      cc: body.cc || [],
      bcc: body.bcc || [],
      subject: body.subject || "",
      body: body.body || "",
      htmlBody: body.htmlBody || body.html_body || "",
      replyTo: body.replyTo || body.reply_to || "",
      attachments: body.attachments || [],
      variables: body.variables || {},
      idempotencyKey: body.idempotencyKey || body.idempotency_key || "",
      includeUnsubscribe: Boolean(body.includeUnsubscribe),
      appOrigin: resolveAppOrigin(request),
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to send email.", code: err.code || "send_failed" },
      { status: err.status || 500 }
    );
  }
}
