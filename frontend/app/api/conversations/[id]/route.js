import { NextResponse } from "next/server";
import {
  deleteConversation,
  getConversationWithMessages,
  setConversationReadState,
  setConversationStatus,
} from "../../../../lib/conversations";
import { requireAuth } from "../../../../lib/session";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const id = Number(params?.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ detail: "Invalid conversation ID." }, { status: 400 });
    }

    const data = await getConversationWithMessages(auth.session.sub, id);
    if (!data) {
      return NextResponse.json({ detail: "Conversation not found." }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to load conversation." },
      { status: err.status || 500 }
    );
  }
}

export async function PATCH(request, { params }) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const id = Number(params?.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ detail: "Invalid conversation ID." }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ detail: "Invalid JSON body." }, { status: 400 });
    }

    let data = null;
    if (typeof body.isRead === "boolean") {
      data = await setConversationReadState(auth.session.sub, id, body.isRead);
    }
    if (body.status) {
      data = await setConversationStatus(auth.session.sub, id, String(body.status));
    }
    if (!data) {
      data = await getConversationWithMessages(auth.session.sub, id);
    }
    if (!data) {
      return NextResponse.json({ detail: "Conversation not found." }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to update conversation." },
      { status: err.status || 500 }
    );
  }
}

export async function DELETE(request, { params }) {
  try {
    const auth = await requireAuth(request, { checkCsrf: true });
    if (auth.error) return auth.error;

    const id = Number(params?.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ detail: "Invalid conversation ID." }, { status: 400 });
    }

    const deleted = await deleteConversation(auth.session.sub, id);
    if (!deleted) {
      return NextResponse.json({ detail: "Conversation not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, deleted });
  } catch (err) {
    return NextResponse.json(
      { detail: err.message || "Failed to delete conversation." },
      { status: err.status || 500 }
    );
  }
}
