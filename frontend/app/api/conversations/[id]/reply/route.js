import { NextResponse } from "next/server";
import {
  getConversationWithMessages,
  recordFollowupJob,
  recordSentEmail,
} from "../../../../../lib/conversations";
import { sendSingleEmail } from "../../../../../lib/gmail";
import { requireAuth } from "../../../../../lib/session";

export const dynamic = "force-dynamic";

function resolveAppOrigin(request) {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  return configured || request.nextUrl.origin;
}

export async function POST(request, { params }) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const id = Number(params?.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ detail: "Invalid conversation ID." }, { status: 400 });
    }

    const existing = await getConversationWithMessages(auth.session.sub, id);
    if (!existing) {
      return NextResponse.json({ detail: "Conversation not found." }, { status: 404 });
    }

    const { conversation } = existing;
    const body = await request.json().catch(() => null);
    const subject = String(
      body?.subject ||
        (conversation.subject.toLowerCase().startsWith("re:")
          ? conversation.subject
          : `Re: ${conversation.subject}`)
    ).trim();
    const messageBody = String(body?.body || "").trim();
    const messageType = body?.messageType === "followup" ? "followup" : "reply";

    if (!messageBody) {
      return NextResponse.json({ detail: "Message body is required." }, { status: 400 });
    }

    if (conversation.conversation_status === "unsubscribed") {
      return NextResponse.json(
        { detail: "Cannot email an unsubscribed recipient." },
        { status: 422 }
      );
    }

    if (messageType === "followup" && conversation.last_received_at) {
      return NextResponse.json(
        { detail: "Recipient has already replied. Follow-up skipped." },
        { status: 409 }
      );
    }

    const result = await sendSingleEmail({
      sub: auth.session.sub,
      to: conversation.recipient_email,
      subject,
      body: messageBody,
      threadId: conversation.gmail_thread_id || "",
      inReplyTo: conversation.last_rfc_message_id || "",
      references: conversation.last_references || conversation.last_rfc_message_id || "",
      includeUnsubscribe: Boolean(body?.includeUnsubscribe),
      appOrigin: resolveAppOrigin(request),
      idempotencyKey: body?.idempotencyKey || "",
    });

    const updated = await recordSentEmail({
      userId: auth.session.sub,
      conversationId: conversation.id,
      gmailMessageId: result.messageId,
      gmailThreadId: result.threadId || conversation.gmail_thread_id,
      inReplyTo: conversation.last_rfc_message_id || "",
      references: conversation.last_references || "",
      senderEmail: result.from,
      recipientEmail: conversation.recipient_email,
      recipientName: conversation.recipient_name,
      companyName: conversation.company_name,
      companyWebsite: conversation.company_website,
      subject,
      bodyText: messageBody,
      bodyHtml: result.htmlBody || "",
      messageType,
    });

    if (messageType === "followup") {
      await recordFollowupJob({
        userId: auth.session.sub,
        conversationId: conversation.id,
        status: "sent",
        draftSubject: subject,
        draftBody: messageBody,
      }).catch(() => {});
    }

    return NextResponse.json({
      ok: true,
      messageId: result.messageId,
      threadId: result.threadId,
      conversation: updated?.conversation,
      messages: updated?.messages || [],
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to send reply.", code: err.code || "reply_failed" },
      { status: err.status || 500 }
    );
  }
}
