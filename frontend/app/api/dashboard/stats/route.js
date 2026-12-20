import { NextResponse } from "next/server";
import { getDashboardStats } from "../../../../lib/conversations";
import { logPerf, startTimer, withServerTiming } from "../../../../lib/perf";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const totalTimer = startTimer();
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const dbTimer = startTimer();
    const stats = await getDashboardStats(auth.session.sub);
    const dbMs = dbTimer();
    const totalMs = totalTimer();
    logPerf("api/dashboard/stats", { dbMs, totalMs });
    return withServerTiming(NextResponse.json(stats), { db: dbMs, total: totalMs });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to load dashboard stats." },
      { status: err.status || 500 }
    );
  }
}
