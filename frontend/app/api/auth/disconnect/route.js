import { NextResponse } from "next/server";
import { disconnectGmail } from "../../../../lib/oauth";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const result = await disconnectGmail(auth.session.sub);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Could not disconnect Gmail." },
      { status: err.status || 500 }
    );
  }
}
