import { NextResponse } from "next/server";
import { getRedis, keys } from "../../../lib/redis";
import { getSession, requireAuth } from "../../../lib/session";

export const dynamic = "force-dynamic";

function sanitizeProfile(input = {}, fallbackName = "") {
  return {
    sender_name: String(input.sender_name || fallbackName || "").trim(),
    sender_company: String(input.sender_company || "").trim(),
    sender_tagline: String(input.sender_tagline || "").trim(),
    sender_services: String(input.sender_services || "").trim(),
    sender_website: String(input.sender_website || "").trim(),
    sender_phone: String(input.sender_phone || "").trim(),
  };
}

export async function GET(request) {
  try {
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({
        ...sanitizeProfile(),
        source: "none",
      });
    }

    const redis = getRedis();
    const saved = await redis.get(keys.settings(session.sub));
    return NextResponse.json({
      ...sanitizeProfile(saved || {}, session.name),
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

    const profile = {
      ...sanitizeProfile(body),
      updatedAt: Date.now(),
    };
    const redis = getRedis();
    await redis.set(keys.settings(auth.session.sub), profile);

    return NextResponse.json({
      ...sanitizeProfile(profile),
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

    return NextResponse.json({
      ...sanitizeProfile({}, auth.session.name),
      source: "default",
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to reset settings." },
      { status: 500 }
    );
  }
}
