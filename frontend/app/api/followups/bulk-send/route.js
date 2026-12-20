import { NextResponse } from "next/server";
import {
  getConversationWithMessages,
  getFollowupSettings,
  recordFollowupJob,
  recordSentEmail,
} from "../../../../lib/conversations";
import { isEmailSuppressed, sendSingleEmail } from "../../../../lib/gmail";
import { syncGmailReplies } from "../../../../lib/gmail-sync";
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
    const drafts = Array.isArray(body?.drafts) ? body.drafts : [];
    if (drafts.length === 0) {
      return NextResponse.json({ detail: "No follow-up drafts to send." }, { status: 400 });
    }

    // Best-effort sync before final eligibility check so newly arrived replies are skipped
    try {
      await syncGmailReplies(auth.session.sub, { maxThreads: 50 });
    } catch {
      // Proceed with DB checks if read scope is not yet upgraded
    }

    const settings = await getFollowupSettings(auth.session.sub);
    const seenRecipients = new Set();
    const results = [];
    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const draft of drafts) {
      const convId = Number(draft?.conversationId);
      if (!Number.isFinite(convId) || convId <= 0) {
        skipped += 1;
        results.push({ conversationId: draft?.conversationId, status: "skipped", reason: "Invalid conversation ID" });
        continue;
      }

      const data = await getConversationWithMessages(auth.session.sub, convId);
      if (!data) {
        skipped += 1;
        results.push({ conversationId: convId, status: "skipped", reason: "Not found" });
        continue;
      }

      const conv = data.conversation;
      const recipientKey = String(conv.recipient_email || "").toLowerCase();

      if (conv.last_received_at || conv.conversation_status === "replied") {
        skipped += 1;
        results.push({ conversationId: convId, email: recipientKey, status: "skipped", reason: "Already replied" });
        continue;
      }
      if (conv.conversation_status === "closed" || conv.conversation_status === "unsubscribed") {
        skipped += 1;
        results.push({ conversationId: convId, email: recipientKey, status: "skipped", reason: conv.conversation_status });
        continue;
      }
      if (Number(conv.followup_count || 0) >= settings.max_followups) {
        skipped += 1;
        results.push({ conversationId: convId, email: recipientKey, status: "skipped", reason: "Max follow-ups reached" });
        continue;
      }
      if (seenRecipients.has(recipientKey)) {
        skipped += 1;
        results.push({ conversationId: convId, email: recipientKey, status: "skipped", reason: "Duplicate recipient" });
        continue;
      }
      if (await isEmailSuppressed(auth.session.sub, recipientKey)) {
        skipped += 1;
        results.push({ conversationId: convId, email: recipientKey, status: "skipped", reason: "Suppressed / unsubscribed" });
        continue;
      }

      const subject = String(draft.subject || conv.subject || "").trim();
      const bodyText = String(draft.body || "").trim();
      if (!bodyText) {
        skipped += 1;
        results.push({ conversationId: convId, email: recipientKey, status: "skipped", reason: "Empty body" });
        continue;
      }

      seenRecipients.add(recipientKey);

      try {
        const sendRes = await sendSingleEmail({
          sub: auth.session.sub,
          to: conv.recipient_email,
          subject,
          body: bodyText,
          threadId: conv.gmail_thread_id || "",
          inReplyTo: conv.last_rfc_message_id || "",
          references: conv.last_references || conv.last_rfc_message_id || "",
          includeUnsubscribe: Boolean(body?.includeUnsubscribe),
          appOrigin: resolveAppOrigin(request),
          idempotencyKey: `followup:${convId}:${conv.followup_count + 1}`,
        });

        await recordSentEmail({
          userId: auth.session.sub,
          conversationId: convId,
          gmailMessageId: sendRes.messageId,
          gmailThreadId: sendRes.threadId || conv.gmail_thread_id,
          inReplyTo: conv.last_rfc_message_id || "",
          references: conv.last_references || "",
          senderEmail: sendRes.from,
          recipientEmail: conv.recipient_email,
          recipientName: conv.recipient_name,
          companyName: conv.company_name,
          companyWebsite: conv.company_website,
          subject,
          bodyText,
          bodyHtml: sendRes.htmlBody || "",
          messageType: "followup",
        });

        await recordFollowupJob({
          userId: auth.session.sub,
          conversationId: convId,
          status: "sent",
          draftSubject: subject,
          draftBody: bodyText,
        }).catch(() => {});

        sent += 1;
        results.push({ conversationId: convId, email: recipientKey, status: "sent", messageId: sendRes.messageId });
      } catch (sendErr) {
        failed += 1;
        await recordFollowupJob({
          userId: auth.session.sub,
          conversationId: convId,
          status: "failed",
          draftSubject: subject,
          draftBody: bodyText,
          errorMessage: sendErr.message,
        }).catch(() => {});
        results.push({ conversationId: convId, email: recipientKey, status: "failed", reason: sendErr.message });
      }
    }

    return NextResponse.json({
      ok: true,
      summary: { total: drafts.length, sent, skipped, failed },
      results,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Bulk follow-up send failed." },
      { status: err.status || 500 }
    );
  }
}
