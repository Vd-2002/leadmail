import { NextResponse } from "next/server";
import {
  getLastSyncTimestamp,
  getUnreadReplyCount,
  listConversations,
} from "../../../lib/conversations";
import { requireAuth } from "../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const sp = request.nextUrl.searchParams;
    const [result, unreadCount, lastSyncedAt] = await Promise.all([
      listConversations(auth.session.sub, {
        view: sp.get("view") || "sent",
        status: sp.get("status") || "all",
        search: sp.get("search") || "",
        unreadOnly: sp.get("unread") === "1",
        dateFrom: sp.get("dateFrom") || "",
        dateTo: sp.get("dateTo") || "",
        sortBy: sp.get("sortBy") || "last_message_at",
        sortDir: sp.get("sortDir") || "desc",
        page: Number(sp.get("page") || 1),
        limit: Number(sp.get("limit") || 25),
      }),
      getUnreadReplyCount(auth.session.sub),
      getLastSyncTimestamp(auth.session.sub),
    ]);

    return NextResponse.json({
      ...result,
      unreadCount,
      lastSyncedAt,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to load conversations." },
      { status: err.status || 500 }
    );
  }
}
