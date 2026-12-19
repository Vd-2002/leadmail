import { NextResponse } from "next/server";
import {
  createCampaign,
  getDailyUsage,
  processCampaignBatch,
  setCampaignStatus,
} from "../../../../lib/gmail";
import { getGmailConnectionSummary } from "../../../../lib/oauth";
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

    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object") {
      return NextResponse.json({ detail: "Invalid JSON request body." }, { status: 400 });
    }

    const action = String(payload.action || "create").toLowerCase();
    const sub = auth.session.sub;
    const appOrigin = resolveAppOrigin(request);

    if (action === "create") {
      const conn = await getGmailConnectionSummary(sub);
      if (!conn.connected) {
        return NextResponse.json(
          { detail: "Connect your Gmail account before sending emails.", code: "gmail_not_connected" },
          { status: 400 }
        );
      }

      const { campaign, items } = await createCampaign({
        sub,
        name: payload.name || "MailCompass Campaign",
        items: payload.items || [],
      });

      const autoProcess = payload.autoProcess !== false;
      if (autoProcess && campaign.pendingCount > 0) {
        const processed = await processCampaignBatch({
          sub,
          campaignId: campaign.id,
          batchSize: payload.batchSize || 5,
          appOrigin,
          includeUnsubscribe: payload.includeUnsubscribe !== false,
        });
        const usage = await getDailyUsage(sub);
        return NextResponse.json({ ...processed, usage });
      }

      const usage = await getDailyUsage(sub);
      return NextResponse.json({ campaign, items, processedInBatch: 0, usage });
    }

    const campaignId = String(payload.campaignId || "").trim();
    if (!campaignId) {
      return NextResponse.json({ detail: "campaignId is required." }, { status: 400 });
    }

    if (action === "pause") {
      const state = await setCampaignStatus(sub, campaignId, "paused");
      return NextResponse.json(state);
    }

    if (action === "resume") {
      const conn = await getGmailConnectionSummary(sub);
      if (!conn.connected) {
        return NextResponse.json(
          { detail: "Connect your Gmail account before sending emails.", code: "gmail_not_connected" },
          { status: 400 }
        );
      }
      await setCampaignStatus(sub, campaignId, "active");
      const processed = await processCampaignBatch({
        sub,
        campaignId,
        batchSize: payload.batchSize || 5,
        appOrigin,
        includeUnsubscribe: payload.includeUnsubscribe !== false,
      });
      const usage = await getDailyUsage(sub);
      return NextResponse.json({ ...processed, usage });
    }

    if (action === "process") {
      const conn = await getGmailConnectionSummary(sub);
      if (!conn.connected) {
        return NextResponse.json(
          { detail: "Connect your Gmail account before sending emails.", code: "gmail_not_connected" },
          { status: 400 }
        );
      }
      const processed = await processCampaignBatch({
        sub,
        campaignId,
        batchSize: payload.batchSize || 5,
        appOrigin,
        includeUnsubscribe: payload.includeUnsubscribe !== false,
      });
      const usage = await getDailyUsage(sub);
      return NextResponse.json({ ...processed, usage });
    }

    return NextResponse.json(
      { detail: `Unsupported bulk action: ${action}` },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Bulk campaign request failed.", code: err.code || "bulk_failed" },
      { status: err.status || 500 }
    );
  }
}
