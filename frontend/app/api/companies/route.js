import { NextResponse } from "next/server";
import {
  clearAllCompanies,
  importCompaniesBatch,
  listCompanies,
} from "../../../lib/db";
import { logPerf, startTimer, withServerTiming } from "../../../lib/perf";
import { requireAuth } from "../../../lib/session";

export const dynamic = "force-dynamic";

const MAX_IMPORT_ROWS = 5000;

export async function GET(request) {
  const totalTimer = startTimer();
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const search = request.nextUrl.searchParams.get("search") || "";
    const filter = request.nextUrl.searchParams.get("filter") || "all";
    const dbTimer = startTimer();
    const companies = await listCompanies(auth.session.sub, { search, filter });
    const dbMs = dbTimer();
    const totalMs = totalTimer();
    logPerf("api/companies:GET", { dbMs, totalMs, count: companies.length });

    return withServerTiming(
      NextResponse.json({
        companies,
        total: companies.length,
        withEmail: companies.filter((c) => Boolean(c.email)).length,
        drafted: companies.filter(
          (c) => c.status === "drafted" || Boolean(c.generated_email)
        ).length,
        sent: companies.filter((c) => c.status === "sent").length,
      }),
      { db: dbMs, total: totalMs }
    );
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to load companies." },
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
      return NextResponse.json(
        { detail: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const rows = Array.isArray(body.rows)
      ? body.rows
      : Array.isArray(body.leads)
      ? body.leads
      : null;

    if (!rows) {
      return NextResponse.json(
        { detail: "Expected an array of company records in `rows`." },
        { status: 400 }
      );
    }

    if (rows.length === 0) {
      return NextResponse.json(
        { detail: "The uploaded file contains no rows." },
        { status: 400 }
      );
    }

    if (rows.length > MAX_IMPORT_ROWS) {
      return NextResponse.json(
        {
          detail: `Import exceeds maximum allowed limit of ${MAX_IMPORT_ROWS} rows per file.`,
        },
        { status: 400 }
      );
    }

    // Never trust user_id from frontend; always scope to authenticated session
    const result = await importCompaniesBatch(auth.session.sub, rows);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to import companies." },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    // Strictly scoped to current authenticated user. Does not delete account or log out.
    const result = await clearAllCompanies(auth.session.sub);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to clear imported company data." },
      { status: 500 }
    );
  }
}
