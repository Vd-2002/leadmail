import { NextResponse } from "next/server";
import {
  deleteCompanyById,
  getCompanyById,
  updateCompanyEmail,
} from "../../../../lib/db";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const id = Number(params?.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ detail: "Invalid company ID." }, { status: 400 });
    }

    const company = await getCompanyById(auth.session.sub, id);
    if (!company) {
      return NextResponse.json(
        { detail: "Company not found or has expired." },
        { status: 404 }
      );
    }

    return NextResponse.json({ company });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to load company." },
      { status: 500 }
    );
  }
}

export async function PATCH(request, { params }) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const id = Number(params?.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ detail: "Invalid company ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
    }

    const allowedStatuses = new Set(["imported", "drafted", "needs_review", "no_fit", "sent"]);
    const nextStatus =
      body.status && allowedStatuses.has(String(body.status))
        ? String(body.status)
        : undefined;

    const updated = await updateCompanyEmail(auth.session.sub, id, {
      subject: body.subject ?? body.generated_subject ?? "",
      body: body.body ?? body.generated_email ?? null,
      meta: body.meta ?? body.generated ?? null,
      status: nextStatus,
    });

    if (!updated) {
      return NextResponse.json(
        { detail: "Company not found or has expired." },
        { status: 404 }
      );
    }

    return NextResponse.json({ company: updated });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to update company email." },
      { status: 500 }
    );
  }
}

export async function DELETE(request, { params }) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const id = Number(params?.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ detail: "Invalid company ID." }, { status: 400 });
    }

    const deleted = await deleteCompanyById(auth.session.sub, id);
    if (!deleted) {
      return NextResponse.json(
        { detail: "Company not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, deleted });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to delete company." },
      { status: 500 }
    );
  }
}
