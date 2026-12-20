import { NextResponse } from "next/server";
import {
  clearAllCompanies,
  listCompanies,
} from "../../../lib/db";
import { requireAuth } from "../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const companies = await listCompanies(auth.session.sub);
    const emails = {};
    const sentIds = {};
    for (const c of companies) {
      if (c.generated) emails[c.id] = c.generated;
      if (c.status === "sent") sentIds[c.id] = true;
    }

    return NextResponse.json({
      fileName: "",
      leads: companies,
      stats: {
        total: companies.length,
        with_email: companies.filter((c) => Boolean(c.email)).length,
      },
      emails,
      sentIds,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to load saved workspace." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  const auth = await requireAuth(request, { checkCsrf: true });
  if (auth.error) return auth.error;
  return NextResponse.json({ ok: true, deprecated: true, use: "/api/companies" });
}

export async function DELETE(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    await clearAllCompanies(auth.session.sub);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to clear workspace." },
      { status: 500 }
    );
  }
}
