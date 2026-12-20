import { NextResponse } from "next/server";
import { deleteCompaniesByIds } from "../../../../lib/db";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => null);
    const ids = Array.isArray(body?.ids) ? body.ids : [];
    if (ids.length === 0) {
      return NextResponse.json(
        { detail: "Select at least one company to delete." },
        { status: 400 }
      );
    }

    const deleted = await deleteCompaniesByIds(auth.session.sub, ids);
    return NextResponse.json({ ok: true, deleted });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to delete selected companies." },
      { status: 500 }
    );
  }
}
