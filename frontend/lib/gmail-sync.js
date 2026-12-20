import {
  getLastSyncTimestamp,
  getTrackedThreadsForSync,
  recordSyncedMessage,
  updateLastSyncTimestamp,
} from "./conversations.js";
import { getValidAccessToken, markConnectionStatus } from "./oauth.js";

const GMAIL_THREADS_BASE =
  "https://gmail.googleapis.com/gmail/v1/users/me/threads";

function getHeader(headers = [], name) {
  const target = name.toLowerCase();
  const h = headers.find((item) => String(item.name || "").toLowerCase() === target);
  return h ? String(h.value || "").trim() : "";
}

function extractEmail(headerVal) {
  const m = String(headerVal || "").match(/<([^>]+)>/);
  const raw = m ? m[1] : String(headerVal || "");
  return raw.trim().toLowerCase();
}

function decodeBase64Url(str) {
  if (!str) return "";
  try {
    return Buffer.from(str.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  } catch {
    return "";
  }
}

function extractBodies(payload) {
  let text = "";
  let html = "";
  if (!payload) return { text, html };

  const mime = String(payload.mimeType || "").toLowerCase();
  if (mime === "text/plain" && payload.body?.data) {
    text = decodeBase64Url(payload.body.data);
  } else if (mime === "text/html" && payload.body?.data) {
    html = decodeBase64Url(payload.body.data);
  }

  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const sub = extractBodies(part);
      if (!text && sub.text) text = sub.text;
      if (!html && sub.html) html = sub.html;
    }
  }
  return { text, html };
}

function isAutoReply(headers = [], subject = "", bodyText = "") {
  const autoSubmitted = getHeader(headers, "Auto-Submitted").toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") return true;
  const xAuto = getHeader(headers, "X-Auto-Response-Suppress");
  if (xAuto) return true;
  const precedence = getHeader(headers, "Precedence").toLowerCase();
  if (precedence === "bulk" || precedence === "auto_reply") return true;
  const subLower = String(subject || "").toLowerCase();
  if (
    subLower.includes("out of office") ||
    subLower.includes("automatic reply:") ||
    subLower.includes("auto-reply:")
  ) {
    return true;
  }
  const bodyLower = String(bodyText || "").slice(0, 300).toLowerCase();
  if (
    bodyLower.includes("i am currently out of the office") ||
    bodyLower.includes("i am away from the office")
  ) {
    return true;
  }
  return false;
}

function toMysqlUtcDatetime(ms) {
  const d = Number.isFinite(Number(ms)) && Number(ms) > 0 ? new Date(Number(ms)) : new Date();
  return d.toISOString().slice(0, 19).replace("T", " ");
}

/**
 * Synchronizes incoming replies ONLY for conversations started by MailCompass.
 * Never imports unrelated private Gmail messages.
 */
export async function syncGmailReplies(userId, { maxThreads = 50 } = {}) {
  const threads = await getTrackedThreadsForSync(userId, maxThreads);
  if (threads.length === 0) {
    await updateLastSyncTimestamp(userId);
    return {
      ok: true,
      syncedThreads: 0,
      newReplies: 0,
      autoRepliesIgnored: 0,
      lastSyncedAt: await getLastSyncTimestamp(userId),
    };
  }

  let { accessToken, email: userEmail } = await getValidAccessToken(userId);
  const normUserEmail = String(userEmail || "").trim().toLowerCase();

  let newReplies = 0;
  let autoRepliesIgnored = 0;
  let syncedThreads = 0;
  let rateLimited = false;
  let scopeError = null;
  let authError = null;

  async function processThread(conv) {
    if (rateLimited || scopeError || authError) return;
    const url = `${GMAIL_THREADS_BASE}/${encodeURIComponent(conv.gmail_thread_id)}?format=full`;
    const fetchWithTimeout = (tok) =>
      fetch(url, {
        headers: { Authorization: `Bearer ${tok}` },
        signal: AbortSignal.timeout(10000),
      });

    let res;
    try {
      res = await fetchWithTimeout(accessToken);
    } catch {
      return;
    }

    if (res.status === 401) {
      const refreshed = await getValidAccessToken(userId, { forceRefresh: true });
      accessToken = refreshed.accessToken;
      res = await fetchWithTimeout(accessToken);
    }

    if (res.status === 403) {
      const errBody = await res.json().catch(() => ({}));
      const msg = String(errBody?.error?.message || "").toLowerCase();
      if (msg.includes("insufficient") || msg.includes("scope")) {
        scopeError = Object.assign(
          new Error(
            "Gmail read permission is required to sync replies. Please click Reconnect Gmail in Settings to grant reply access."
          ),
          { status: 403, code: "insufficient_scope", needsScopeUpgrade: true }
        );
      }
      return;
    }

    if (res.status === 404) return;
    if (res.status === 429) {
      rateLimited = true;
      return;
    }
    if (!res.ok) {
      if (res.status === 401) {
        await markConnectionStatus(userId, "revoked", "Gmail rejected access token during sync.");
        authError = Object.assign(
          new Error("Gmail authorization expired or was revoked. Please reconnect Gmail."),
          { status: 401, code: "gmail_revoked" }
        );
      }
      return;
    }

    const data = await res.json().catch(() => ({}));
    const messages = Array.isArray(data.messages) ? data.messages : [];
    syncedThreads += 1;

    for (const gm of messages) {
      const gmailMessageId = String(gm.id || "").trim();
      if (!gmailMessageId) continue;
      const headers = gm.payload?.headers || [];
      const fromHeader = getHeader(headers, "From");
      const toHeader = getHeader(headers, "To");
      const senderEmail = extractEmail(fromHeader);
      const recipientEmail = extractEmail(toHeader);
      const subject = getHeader(headers, "Subject") || conv.subject;
      const rfcMessageId = getHeader(headers, "Message-ID");
      const inReplyTo = getHeader(headers, "In-Reply-To");
      const { text, html } = extractBodies(gm.payload);
      const bodyText =
        text ||
        (html ? html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "") ||
        gm.snippet ||
        "";
      const direction =
        senderEmail && normUserEmail && senderEmail === normUserEmail
          ? "outgoing"
          : "incoming";
      const auto = direction === "incoming" && isAutoReply(headers, subject, bodyText);
      const dateSql = toMysqlUtcDatetime(gm.internalDate);

      const inserted = await recordSyncedMessage(userId, conv, {
        gmailMessageId,
        gmailThreadId: String(gm.threadId || conv.gmail_thread_id),
        rfcMessageId,
        inReplyTo,
        direction,
        senderEmail,
        recipientEmail,
        subject,
        bodyText,
        bodyHtml: html,
        dateSql,
        messageType: "reply",
        isAutoReply: auto,
      });

      if (inserted && direction === "incoming") {
        if (auto) autoRepliesIgnored += 1;
        else newReplies += 1;
      }
    }
  }

  // Controlled concurrency of 5 threads per batch to stay well under Gmail quotas
  const CONCURRENCY = 5;
  for (let i = 0; i < threads.length; i += CONCURRENCY) {
    if (rateLimited || scopeError || authError) break;
    await Promise.all(threads.slice(i, i + CONCURRENCY).map(processThread));
  }

  if (scopeError) throw scopeError;
  if (authError) throw authError;

  await updateLastSyncTimestamp(userId);
  return {
    ok: true,
    syncedThreads,
    newReplies,
    autoRepliesIgnored,
    lastSyncedAt: await getLastSyncTimestamp(userId),
  };
}
