import { NextResponse } from "next/server";
import {
  computeProfileHash,
  normalizeProfile,
  validateProfile,
} from "../../../lib/profile";
import { getRedis, keys } from "../../../lib/redis";
import { getSession, requireAuth } from "../../../lib/session";

export const dynamic = "force-dynamic";

function sanitizePersona(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const listOfStrings = (val, max = 12) =>
    Array.isArray(val)
      ? val.map((x) => String(x || "").trim()).filter(Boolean).slice(0, max)
      : [];
  return {
    niche_category: String(raw.niche_category || "").trim(),
    one_line_positioning: String(raw.one_line_positioning || "").trim(),
    offer_summary: String(raw.offer_summary || "").trim(),
    value_props: listOfStrings(raw.value_props, 8),
    pain_points_solved: listOfStrings(raw.pain_points_solved, 10),
    proof_points: listOfStrings(raw.proof_points, 10),
    vocabulary: listOfStrings(raw.vocabulary, 15),
    typical_cta: String(raw.typical_cta || "").trim(),
    tone_rules: String(raw.tone_rules || "").trim(),
    do_not_claim: listOfStrings(raw.do_not_claim, 12),
  };
}

export async function GET(request) {
  try {
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({
        ...normalizeProfile(),
        sender_name: "",
        persona: null,
        profile_hash: "",
        source: "none",
      });
    }

    const redis = getRedis();
    const saved = await redis.get(keys.settings(session.sub));
    const profile = normalizeProfile(saved || {}, session.name);
    const computedHash = await computeProfileHash(profile);
    const hasFreshPersona =
      saved?.persona && saved?.profile_hash && saved.profile_hash === computedHash;

    return NextResponse.json({
      ...profile,
      sender_name: profile.full_name,
      persona: hasFreshPersona ? sanitizePersona(saved.persona) : null,
      profile_hash: hasFreshPersona ? computedHash : "",
      source: saved ? "saved" : "default",
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to load settings." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
    }

    const { valid, errors, profile } = validateProfile(body, { requireCore: true });
    if (!valid) {
      const firstError = Object.values(errors)[0] || "Invalid profile data.";
      return NextResponse.json(
        { detail: firstError, errors },
        { status: 400 }
      );
    }

    const profileHash = await computeProfileHash(profile);
    const redis = getRedis();
    const existing = await redis.get(keys.settings(auth.session.sub));

    let persona = null;
    if (body.persona !== undefined) {
      const hashMatches = !body.profile_hash || body.profile_hash === profileHash;
      persona = hashMatches ? sanitizePersona(body.persona) : null;
    } else if (existing?.profile_hash === profileHash && existing?.persona) {
      persona = sanitizePersona(existing.persona);
    }

    const record = {
      ...profile,
      sender_name: profile.full_name,
      persona,
      profile_hash: profileHash,
      updatedAt: Date.now(),
    };

    await redis.set(keys.settings(auth.session.sub), record);

    return NextResponse.json({
      ...profile,
      sender_name: profile.full_name,
      persona,
      profile_hash: profileHash,
      source: "saved",
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to save settings." },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const redis = getRedis();
    await redis.del(keys.settings(auth.session.sub));

    const empty = normalizeProfile({}, auth.session.name);
    return NextResponse.json({
      ...empty,
      sender_name: empty.full_name,
      persona: null,
      profile_hash: "",
      source: "default",
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to reset settings." },
      { status: 500 }
    );
  }
}
