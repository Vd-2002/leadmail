import { NextResponse } from "next/server";
import {
  getLastSyncTimestamp,
  getUnreadReplyCount,
} from "../../../../lib/conversations";
import { syncGmailReplies } from "../../../../lib/gmail-sync";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const [unreadCount, lastSyncedAt] = await Promise.all([
      getUnreadReplyCount(auth.session.sub),
      getLastSyncTimestamp(auth.session.sub),
    ]);
    return NextResponse.json({ unreadCount, lastSyncedAt });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to get sync status." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const result = await syncGmailReplies(auth.session.sub, { maxThreads: 50 });
    const unreadCount = await getUnreadReplyCount(auth.session.sub);
    return NextResponse.json({ ...result, unreadCount });
  } catch (err) {
    return NextResponse.json(
      {
        detail: err.message || "Gmail sync failed.",
        code: err.code || "sync_failed",
        needsScopeUpgrade: Boolean(err.needsScopeUpgrade),
      },
      { status: err.status || 500 }
    );
  }
}
