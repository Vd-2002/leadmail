import { NextResponse } from "next/server";
import { CACHE_VERSION, SETTINGS_SCHEMA_VERSION } from "../../../lib/profile";

export const dynamic = "force-dynamic";

export async function GET() {
  const rawSha =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_GIT_SHA ||
    "local";
  return NextResponse.json({
    service: "frontend",
    git_sha: rawSha.slice(0, 7),
    cache_version: CACHE_VERSION,
    schema_version: SETTINGS_SCHEMA_VERSION,
  });
}
