import { NextResponse } from "next/server";
import { setAccountPassword } from "../../../../lib/db";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => ({}));
    const password = String(body?.password || "");
    await setAccountPassword(auth.session.sub, password);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Could not update password." },
      { status: err.status || 500 }
    );
  }
}
