import { NextResponse } from "next/server";
import {
  getCampaignState,
  getDailyUsage,
  listCampaigns,
  listSuppressed,
} from "../../../../lib/gmail";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const sub = auth.session.sub;
    const campaignId = request.nextUrl.searchParams.get("campaignId");

    try {
      if (campaignId) {
        const [state, usage] = await Promise.all([
          getCampaignState(sub, campaignId),
          getDailyUsage(sub),
        ]);
        return NextResponse.json({ ...state, usage });
      }

      const [campaigns, usage, suppressed] = await Promise.all([
        listCampaigns(sub),
        getDailyUsage(sub),
        listSuppressed(sub),
      ]);

      return NextResponse.json({
        campaigns,
        usage,
        suppressed,
      });
    } catch {
      return NextResponse.json({
        campaigns: [],
        usage: { sentToday: 0, dailyLimit: 250 },
        suppressed: [],
      });
    }
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Could not load email status." },
      { status: err.status || 500 }
    );
  }
}
