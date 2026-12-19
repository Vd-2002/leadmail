import { NextResponse } from "next/server";
import { markOnboardingCompleted, saveUserProfile } from "../../../../lib/db";
import { normalizeProfile } from "../../../../lib/profile";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => ({}));
    if (body?.profile && typeof body.profile === "object") {
      const normalized = normalizeProfile(body.profile);
      await saveUserProfile(auth.session.sub, normalized);
    }

    const user = await markOnboardingCompleted(auth.session.sub);
    return NextResponse.json({
      ok: true,
      onboardingCompleted: Boolean(user?.onboardingCompleted ?? true),
      user,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Could not complete onboarding." },
      { status: err.status || 500 }
    );
  }
}
