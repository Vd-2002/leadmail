import { NextResponse } from "next/server";
import { getDashboardStats } from "../../../../lib/conversations";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const stats = await getDashboardStats(auth.session.sub);
    return NextResponse.json(stats);
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to load dashboard stats." },
      { status: err.status || 500 }
    );
  }
}
