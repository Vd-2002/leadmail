import { NextResponse } from "next/server";
import { deleteUserAccount } from "../../../../lib/db";
import { disconnectGmail } from "../../../../lib/oauth";
import {
  SESSION_COOKIE_NAME,
  clearCookie,
  destroySession,
  requireAuth,
} from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function DELETE(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const { sub, sid } = auth.session;

    // Best-effort revoke Gmail OAuth token before deleting account records
    try {
      await disconnectGmail(sub);
    } catch {
      // Proceed with deletion even if token revocation fails
    }

    await deleteUserAccount(sub);
    await destroySession(sid);

    const res = NextResponse.json({ ok: true, deleted: true });
    clearCookie(res, SESSION_COOKIE_NAME, request);
    return res;
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Account deletion failed." },
      { status: err.status || 500 }
    );
  }
}
