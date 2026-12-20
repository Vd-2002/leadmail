import { NextResponse } from "next/server";
import { recordSentEmail } from "../../../../lib/conversations";
import { getCompanyById, markCompanySent } from "../../../../lib/db";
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

    // If a companyId is supplied, enforce ownership + 24h expiration before sending
    // and capture a permanent snapshot for future replies & follow-ups.
    let company = null;
    const companyId = body.companyId || body.recipientId;
    if (companyId !== undefined && companyId !== null && String(companyId).trim() !== "") {
      const numericId = Number(companyId);
      if (Number.isFinite(numericId) && numericId > 0) {
        company = await getCompanyById(auth.session.sub, numericId);
        if (!company) {
          return NextResponse.json(
            { detail: "This company record has expired or does not exist.", code: "company_expired" },
            { status: 404 }
          );
        }
      }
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
      threadId: body.threadId || "",
      inReplyTo: body.inReplyTo || "",
      references: body.references || "",
      attachments: body.attachments || [],
      variables: body.variables || {},
      idempotencyKey: body.idempotencyKey || body.idempotency_key || "",
      includeUnsubscribe: Boolean(body.includeUnsubscribe),
      appOrigin: resolveAppOrigin(request),
    });

    // Save permanently in email_conversations + email_messages (independent of companies table)
    let conversation = null;
    try {
      const companySnapshot = company
        ? {
            company_name: company.name || company.company_name || "",
            website: company.website || "",
            contact_name: company.contact_name || "",
            address: company.address || "",
            research: company.generated?.structured_research || company.generated?.research || null,
            matched_offer: company.generated?.matched_offer || "",
          }
        : null;

      const saved = await recordSentEmail({
        userId: auth.session.sub,
        conversationId: body.conversationId || null,
        gmailMessageId: result.messageId,
        gmailThreadId: result.threadId,
        senderEmail: result.from,
        recipientEmail: result.to[0],
        recipientName: body.recipientName || company?.contact_name || company?.name || "",
        companyName: body.companyName || company?.name || company?.company_name || "",
        companyWebsite: body.companyWebsite || company?.website || "",
        companySnapshot,
        subject: result.subject || body.subject || "",
        bodyText: result.body || body.body || "",
        bodyHtml: result.htmlBody || "",
        messageType: body.messageType || "initial",
      });
      conversation = saved?.conversation || null;
    } catch (persistErr) {
      // Gmail succeeded; do NOT resend. Log warning and return partial status for reconciliation.
      console.error("[MailCompass] Sent via Gmail but DB conversation save failed:", persistErr.message);
    }

    if (company?.id) {
      await markCompanySent(auth.session.sub, company.id).catch(() => {});
    }

    return NextResponse.json({
      ...result,
      conversationId: conversation?.id || null,
      conversation,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to send email.", code: err.code || "send_failed" },
      { status: err.status || 500 }
    );
  }
}
