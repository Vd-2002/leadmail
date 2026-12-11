import { NextResponse } from "next/server";
import {
  ALLOWED_SETTINGS_KEYS,
  CACHE_VERSION,
  PROFILE_FIELDS,
  SETTINGS_SCHEMA_VERSION,
  computeProfileHash,
  detectLegacySettings,
  isProfileComplete,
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
    positioning: String(raw.positioning || raw.one_line_positioning || "").trim(),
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

function buildAllowlistedRecord(profile, persona, personaProfileHash) {
  const rec = {};
  for (const field of PROFILE_FIELDS) {
    rec[field] = profile[field];
  }
  rec.persona = persona ? sanitizePersona(persona) : null;
  rec.persona_profile_hash = rec.persona ? String(personaProfileHash || "") : "";
  rec.schema_version = SETTINGS_SCHEMA_VERSION;
  return rec;
}

function formatReadResponse(stored, extra = {}) {
  const profile = normalizeProfile(stored || {});
  return {
    ...profile,
    persona: stored?.persona ? sanitizePersona(stored.persona) : null,
    persona_profile_hash: String(stored?.persona_profile_hash || ""),
    schema_version: SETTINGS_SCHEMA_VERSION,
    cache_version: CACHE_VERSION,
    legacy_detected: Boolean(extra.legacy_detected),
    legacy_keys: extra.legacy_keys || [],
    source: extra.source || "default",
  };
}

export async function GET(request) {
  try {
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json(formatReadResponse(null, { source: "none" }));
    }

    const redis = getRedis();
    const saved = await redis.get(keys.settings(session.sub));
    if (!saved) {
      return NextResponse.json(formatReadResponse(null, { source: "default" }));
    }

    const { legacy_detected, legacy_keys } = detectLegacySettings(saved);
    const profile = normalizeProfile(saved);
    const computedHash = await computeProfileHash(profile);
    const storedHash = String(saved.persona_profile_hash || "");
    const hasFreshPersona =
      !legacy_detected &&
      Boolean(saved.persona) &&
      Boolean(storedHash) &&
      storedHash === computedHash;

    return NextResponse.json({
      ...profile,
      persona: hasFreshPersona ? sanitizePersona(saved.persona) : null,
      persona_profile_hash: hasFreshPersona ? computedHash : "",
      schema_version: SETTINGS_SCHEMA_VERSION,
      cache_version: CACHE_VERSION,
      legacy_detected,
      legacy_keys,
      source: legacy_detected ? "legacy" : "saved",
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
    const submittedHash = String(body.persona_profile_hash || body.profile_hash || "");
    const redis = getRedis();
    const key = keys.settings(auth.session.sub);

    let persona = null;
    if (body.persona !== undefined && body.persona !== null) {
      const hashMatches = !submittedHash || submittedHash === profileHash;
      persona = hashMatches ? sanitizePersona(body.persona) : null;
    }

    // Full object replacement with strictly allowlisted keys (never merge/spread old record).
    const record = buildAllowlistedRecord(profile, persona, profileHash);
    const allowedSet = new Set(ALLOWED_SETTINGS_KEYS);
    for (const k of Object.keys(record)) {
      if (!allowedSet.has(k)) delete record[k];
    }

    await redis.set(key, record);
    const stored = await redis.get(key);

    return NextResponse.json(
      formatReadResponse(stored, {
        legacy_detected: false,
        legacy_keys: [],
        source: "saved",
      })
    );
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

    const mode = request.nextUrl?.searchParams?.get("mode") || "all";
    const redis = getRedis();
    const key = keys.settings(auth.session.sub);

    if (mode === "legacy") {
      const existing = await redis.get(key);
      const cleaned = normalizeProfile(existing || {});
      if (isProfileComplete(cleaned)) {
        const cleanRecord = buildAllowlistedRecord(cleaned, null, "");
        await redis.set(key, cleanRecord);
        const stored = await redis.get(key);
        return NextResponse.json(
          formatReadResponse(stored, {
            legacy_detected: false,
            legacy_keys: [],
            source: "saved",
          })
        );
      }
      await redis.del(key);
      return NextResponse.json(
        formatReadResponse(null, {
          legacy_detected: false,
          legacy_keys: [],
          source: "cleaned",
        })
      );
    }

    await redis.del(key);
    return NextResponse.json(
      formatReadResponse(null, {
        legacy_detected: false,
        legacy_keys: [],
        source: "reset",
      })
    );
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to reset settings." },
      { status: 500 }
    );
  }
}
