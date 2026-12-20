import crypto from "crypto";
import { sha256Hex } from "./crypto.js";
import { getUserBySub, getUserProfile } from "./db.js";
import {
  buildMimeBase64Url,
  parseAddressList,
  substituteVariables,
  textToBasicHtml,
} from "./mime.js";
import { getValidAccessToken, markConnectionStatus } from "./oauth.js";
import { getRedis, keys } from "./redis.js";

const GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const MAX_ATTEMPTS = 3;
const DEDUPE_TTL_SECONDS = 30;
const MAX_ATTACHMENTS_BYTES = 8 * 1024 * 1024; // 8 MB safe limit for Vercel + Gmail MIME

export function getSendingLimits() {
  return {
    dailyLimit: Math.max(1, Number(process.env.DAILY_SEND_LIMIT || 250)),
    perMinuteLimit: Math.max(1, Number(process.env.PER_MINUTE_SEND_LIMIT || 20)),
    maxBatchSize: 10,
  };
}

function todayUtcKey() {
  return new Date().toISOString().slice(0, 10);
}

function minuteUtcKey() {
  return new Date().toISOString().slice(0, 16);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getDailyUsage(sub) {
  const redis = getRedis();
  const { dailyLimit, perMinuteLimit } = getSendingLimits();
  const count = Number((await redis.get(keys.dailyCount(sub, todayUtcKey()))) || 0);
  return {
    sentToday: count,
    dailyLimit,
    remainingToday: Math.max(0, dailyLimit - count),
    perMinuteLimit,
  };
}

async function enforceSendingLimits(sub) {
  const redis = getRedis();
  const { dailyLimit, perMinuteLimit } = getSendingLimits();
  const dayKey = keys.dailyCount(sub, todayUtcKey());
  const minKey = keys.minuteRate(sub, minuteUtcKey());

  const [dayCount, minCount] = await Promise.all([
    redis.get(dayKey),
    redis.get(minKey),
  ]);

  if (Number(dayCount || 0) >= dailyLimit) {
    throw Object.assign(
      new Error(`Daily sending limit (${dailyLimit}) reached for your account.`),
      { status: 429, code: "daily_limit_exceeded", permanent: false }
    );
  }
  if (Number(minCount || 0) >= perMinuteLimit) {
    throw Object.assign(
      new Error("Rate limit reached. Please pause briefly before sending more emails."),
      { status: 429, code: "rate_limit_exceeded", permanent: false }
    );
  }
}

async function incrementCounters(sub) {
  const redis = getRedis();
  const dayKey = keys.dailyCount(sub, todayUtcKey());
  const minKey = keys.minuteRate(sub, minuteUtcKey());

  const nextDay = await redis.incr(dayKey);
  if (nextDay === 1) await redis.expire(dayKey, 60 * 60 * 48);

  const nextMin = await redis.incr(minKey);
  if (nextMin === 1) await redis.expire(minKey, 120);
}

export async function listSuppressed(sub) {
  const redis = getRedis();
  const raw = await redis.hgetall(keys.suppressed(sub));
  if (!raw || typeof raw !== "object") return [];
  return Object.entries(raw).map(([email, meta]) => {
    let parsed = {};
    if (typeof meta === "string") {
      try {
        parsed = JSON.parse(meta);
      } catch {
        parsed = { reason: meta };
      }
    } else if (meta && typeof meta === "object") {
      parsed = meta;
    }
    return { email, ...parsed };
  });
}

export async function isEmailSuppressed(sub, email) {
  const redis = getRedis();
  const val = await redis.hget(keys.suppressed(sub), String(email || "").trim().toLowerCase());
  return Boolean(val);
}

export async function addSuppression(sub, email, reason = "unsubscribed") {
  const [clean] = parseAddressList(email, { required: true });
  const redis = getRedis();
  await redis.hset(keys.suppressed(sub), {
    [clean]: JSON.stringify({
      reason,
      createdAt: Date.now(),
    }),
  });
  return clean;
}

export async function removeSuppression(sub, email) {
  const [clean] = parseAddressList(email, { required: true });
  const redis = getRedis();
  await redis.hdel(keys.suppressed(sub), clean);
  return clean;
}

async function createUnsubscribeLink(sub, recipientEmail, appOrigin) {
  if (!appOrigin) return "";
  const rawToken = crypto.randomBytes(24).toString("base64url");
  const tokenHash = sha256Hex(rawToken);
  const redis = getRedis();
  await redis.set(
    keys.unsubToken(tokenHash),
    { sub, email: recipientEmail.toLowerCase(), createdAt: Date.now() },
    { ex: 60 * 60 * 24 * 90 }
  );
  return `${appOrigin.replace(/\/$/, "")}/api/unsubscribe?token=${encodeURIComponent(rawToken)}`;
}

export async function processUnsubscribeToken(rawToken) {
  if (!rawToken) return null;
  const tokenHash = sha256Hex(rawToken);
  const redis = getRedis();
  const record = await redis.get(keys.unsubToken(tokenHash));
  if (!record?.sub || !record?.email) return null;
  await addSuppression(record.sub, record.email, "recipient_unsubscribed");
  return record;
}

function validateAttachments(attachments) {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  let totalBytes = 0;
  for (const att of attachments) {
    if (!att || !att.filename || !att.contentBase64) {
      throw Object.assign(new Error("Each attachment must include filename and contentBase64."), {
        status: 400,
        permanent: true,
      });
    }
    const raw = String(att.contentBase64).replace(/^data:[^;]+;base64,/, "");
    totalBytes += Math.floor((raw.length * 3) / 4);
  }
  if (totalBytes > MAX_ATTACHMENTS_BYTES) {
    throw Object.assign(new Error("Total attachment size exceeds 8 MB limit."), {
      status: 400,
      permanent: true,
    });
  }
  return attachments;
}

function classifyGmailError(statusCode, payload) {
  const reason = String(
    payload?.error?.errors?.[0]?.reason || payload?.error?.status || ""
  ).toLowerCase();
  const message = String(payload?.error?.message || "Gmail API error");

  if (statusCode === 401) {
    return { status: 401, retryable: false, permanent: true, reason: "unauthorized", message };
  }
  if (
    statusCode === 429 ||
    (statusCode === 403 &&
      (reason.includes("ratelimit") ||
        reason.includes("dailylimit") ||
        reason.includes("quota")))
  ) {
    return {
      status: 429,
      retryable: true,
      permanent: false,
      reason: "quota_exceeded",
      message: "Gmail sending quota or rate limit exceeded. Please try again later.",
    };
  }
  if (statusCode === 403) {
    return {
      status: 403,
      retryable: false,
      permanent: true,
      reason: "insufficient_permission",
      message: "Insufficient Gmail permissions to send email. Reconnect Gmail and grant send permission.",
    };
  }
  if (statusCode >= 500) {
    return { status: 502, retryable: true, permanent: false, reason: "gmail_server_error", message };
  }
  return { status: 400, retryable: false, permanent: true, reason: "bad_request", message };
}

export async function sendSingleEmail({
  sub,
  to,
  cc = [],
  bcc = [],
  subject,
  body,
  htmlBody = "",
  replyTo = "",
  threadId = "",
  inReplyTo = "",
  references = "",
  attachments = [],
  variables = {},
  idempotencyKey = "",
  includeUnsubscribe = false,
  appOrigin = "",
}) {
  const toList = parseAddressList(to, { required: true });
  const ccList = parseAddressList(cc, { required: false });
  const bccList = parseAddressList(bcc, { required: false });
  const cleanReplyTo = replyTo ? parseAddressList(replyTo, { required: false })[0] || "" : "";
  const validAttachments = validateAttachments(attachments);

  // Check suppression list for every recipient
  for (const recipient of [...toList, ...ccList, ...bccList]) {
    if (await isEmailSuppressed(sub, recipient)) {
      throw Object.assign(
        new Error(`Recipient ${recipient} is on your unsubscribe/suppression list.`),
        { status: 422, code: "recipient_suppressed", permanent: true }
      );
    }
  }

  await enforceSendingLimits(sub);

  const renderedSubject = substituteVariables(subject || "", variables);
  const renderedBody = substituteVariables(body || "", variables);
  // Send clean text/plain for 1-to-1 outreach unless explicit htmlBody is passed.
  // Synthetic HTML wrappers increase Gmail Promotions-tab classification.
  const renderedHtml = htmlBody
    ? substituteVariables(htmlBody, variables)
    : "";

  const redis = getRedis();
  const dedupeHash = sha256Hex(
    idempotencyKey
      ? `key:${idempotencyKey}`
      : `${toList.join(",")}|${ccList.join(",")}|${bccList.join(",")}|${renderedSubject}|${renderedBody}`
  );
  const dedupeKey = keys.sendDedupe(sub, dedupeHash);
  const existingSend = await redis.get(dedupeKey);
  if (existingSend) {
    throw Object.assign(
      new Error("This email was already sent moments ago. Duplicate send prevented."),
      { status: 409, code: "duplicate_send", permanent: true }
    );
  }

  // Read sender display name from MySQL (NOT stale Redis settings).
  const [profile, dbUser] = await Promise.all([
    getUserProfile(sub).catch(() => null),
    getUserBySub(sub).catch(() => null),
  ]);
  const fromName = String(profile?.full_name || dbUser?.name || "").trim();

  let { accessToken, email: connectedEmail } = await getValidAccessToken(sub);

  const unsubscribeUrl =
    includeUnsubscribe && appOrigin
      ? await createUnsubscribeLink(sub, toList[0], appOrigin)
      : "";

  const rawMime = buildMimeBase64Url({
    fromEmail: connectedEmail,
    fromName,
    to: toList,
    cc: ccList,
    bcc: bccList,
    replyTo: cleanReplyTo || connectedEmail,
    inReplyTo,
    references,
    subject: renderedSubject,
    textBody: renderedBody,
    htmlBody: renderedHtml,
    attachments: validAttachments,
    unsubscribeUrl,
  });

  const payloadBody = {
    raw: rawMime,
    ...(threadId ? { threadId: String(threadId).trim() } : {}),
  };

  let lastErr = null;
  let refreshedOn401 = false;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let res;
    let data = {};
    try {
      res = await fetch(GMAIL_SEND_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payloadBody),
      });
      data = await res.json().catch(() => ({}));
    } catch {
      lastErr = Object.assign(
        new Error("Could not reach Gmail API. Please try again."),
        { status: 502, retryable: true, permanent: false }
      );
      if (attempt < MAX_ATTEMPTS) {
        await sleep(350 * 2 ** (attempt - 1));
        continue;
      }
      throw lastErr;
    }

    if (res.ok && data.id) {
      await incrementCounters(sub);
      await redis.set(
        dedupeKey,
        { messageId: data.id, threadId: data.threadId || threadId || "", sentAt: Date.now() },
        { ex: DEDUPE_TTL_SECONDS }
      );
      const usage = await getDailyUsage(sub);
      return {
        ok: true,
        from: connectedEmail,
        to: toList,
        messageId: data.id,
        threadId: data.threadId || threadId || "",
        subject: renderedSubject,
        body: renderedBody,
        htmlBody: renderedHtml,
        ...usage,
      };
    }

    const classified = classifyGmailError(res.status, data);
    if (res.status === 401 && !refreshedOn401) {
      refreshedOn401 = true;
      const refreshed = await getValidAccessToken(sub, { forceRefresh: true });
      accessToken = refreshed.accessToken;
      continue;
    }

    if (res.status === 401) {
      await markConnectionStatus(
        sub,
        "revoked",
        "Gmail rejected access token. Reconnect required."
      );
    }

    lastErr = Object.assign(new Error(classified.message), classified);
    if (!classified.retryable || attempt >= MAX_ATTEMPTS) {
      throw lastErr;
    }
    await sleep(400 * 2 ** (attempt - 1));
  }

  throw lastErr || new Error("Failed to send email via Gmail.");
}

// ---------- Persistent Bulk Campaigns ----------

export async function createCampaign({ sub, name = "Outreach Campaign", items = [] }) {
  if (!Array.isArray(items) || items.length === 0) {
    throw Object.assign(new Error("Campaign must contain at least one recipient."), {
      status: 400,
    });
  }

  const campaignId = `cmp_${crypto.randomBytes(8).toString("hex")}`;
  const seenRecipients = new Set();
  const normalizedItems = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i] || {};
    const recipientId = String(item.recipientId ?? item.id ?? i);
    const toRaw = String(item.to || "").trim().toLowerCase();

    let status = "pending";
    let error = "";

    try {
      const [validTo] = parseAddressList(toRaw, { required: true });
      if (seenRecipients.has(validTo)) {
        status = "skipped";
        error = "Duplicate recipient in campaign";
      } else {
        seenRecipients.add(validTo);
      }
    } catch (err) {
      status = "failed";
      error = err.message || "Invalid email address";
    }

    normalizedItems.push({
      recipientId,
      name: String(item.name || ""),
      to: toRaw,
      cc: item.cc || [],
      bcc: item.bcc || [],
      replyTo: String(item.replyTo || ""),
      subject: String(item.subject || ""),
      body: String(item.body || ""),
      htmlBody: String(item.htmlBody || ""),
      variables: item.variables && typeof item.variables === "object" ? item.variables : {},
      status,
      attempts: 0,
      messageId: "",
      error,
      updatedAt: Date.now(),
    });
  }

  const summary = summarizeItems(normalizedItems);
  const now = Date.now();
  const campaign = {
    id: campaignId,
    sub,
    name: String(name || "Outreach Campaign").slice(0, 120),
    status: summary.pending > 0 ? "active" : "completed",
    ...summary,
    createdAt: now,
    updatedAt: now,
    lastProcessedAt: null,
    lastError: "",
  };

  const redis = getRedis();
  await redis.set(keys.campaign(sub, campaignId), campaign);
  await redis.set(keys.campaignItems(sub, campaignId), normalizedItems);

  const index = (await redis.get(keys.campaignsIndex(sub))) || [];
  const nextIndex = [campaignId, ...index.filter((id) => id !== campaignId)].slice(0, 30);
  await redis.set(keys.campaignsIndex(sub), nextIndex);

  return { campaign, items: normalizedItems };
}

function summarizeItems(items) {
  let pending = 0;
  let processing = 0;
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const it of items) {
    if (it.status === "pending") pending += 1;
    else if (it.status === "processing") processing += 1;
    else if (it.status === "sent") sent += 1;
    else if (it.status === "failed") failed += 1;
    else if (it.status === "skipped") skipped += 1;
  }
  return {
    totalCount: items.length,
    pendingCount: pending,
    processingCount: processing,
    sentCount: sent,
    failedCount: failed,
    skippedCount: skipped,
    pending,
  };
}

export async function getCampaignState(sub, campaignId) {
  const redis = getRedis();
  const campaign = await redis.get(keys.campaign(sub, campaignId));
  if (!campaign || campaign.sub !== sub) {
    throw Object.assign(new Error("Campaign not found."), { status: 404 });
  }
  const items = (await redis.get(keys.campaignItems(sub, campaignId))) || [];
  return { campaign, items };
}

export async function listCampaigns(sub) {
  const redis = getRedis();
  const index = (await redis.get(keys.campaignsIndex(sub))) || [];
  if (!Array.isArray(index) || index.length === 0) return [];
  const results = await Promise.all(
    index.slice(0, 15).map((id) => redis.get(keys.campaign(sub, id)))
  );
  return results.filter((c) => c && c.sub === sub);
}

export async function setCampaignStatus(sub, campaignId, targetStatus) {
  const redis = getRedis();
  const { campaign, items } = await getCampaignState(sub, campaignId);
  if (campaign.status === "completed") return { campaign, items };
  const next = {
    ...campaign,
    status: targetStatus,
    updatedAt: Date.now(),
  };
  await redis.set(keys.campaign(sub, campaignId), next);
  return { campaign: next, items };
}

export async function processCampaignBatch({
  sub,
  campaignId,
  batchSize = 5,
  appOrigin = "",
  includeUnsubscribe = true,
}) {
  const { maxBatchSize } = getSendingLimits();
  const boundedBatch = Math.min(maxBatchSize, Math.max(1, Number(batchSize) || 5));

  const redis = getRedis();
  const { campaign, items } = await getCampaignState(sub, campaignId);

  if (campaign.status === "paused") {
    return { campaign, items, processedInBatch: 0 };
  }
  if (campaign.status === "completed") {
    return { campaign, items, processedInBatch: 0 };
  }

  let processed = 0;
  let lastError = "";
  let stopBatch = false;

  for (const item of items) {
    if (processed >= boundedBatch || stopBatch) break;
    if (item.status !== "pending") continue;

    item.status = "processing";
    item.attempts = Number(item.attempts || 0) + 1;
    item.updatedAt = Date.now();
    await redis.set(keys.campaignItems(sub, campaignId), items);

    try {
      const res = await sendSingleEmail({
        sub,
        to: item.to,
        cc: item.cc,
        bcc: item.bcc,
        subject: item.subject,
        body: item.body,
        htmlBody: item.htmlBody,
        replyTo: item.replyTo,
        variables: item.variables,
        idempotencyKey: `cmp:${campaignId}:${item.recipientId}:${item.to}`,
        includeUnsubscribe,
        appOrigin,
      });
      item.status = "sent";
      item.messageId = res.messageId;
      item.error = "";
      item.updatedAt = Date.now();
      processed += 1;
    } catch (err) {
      const code = err.code || "";
      if (code === "recipient_suppressed") {
        item.status = "skipped";
        item.error = err.message;
        processed += 1;
      } else if (code === "duplicate_send") {
        item.status = "sent";
        item.error = "";
        processed += 1;
      } else if (code === "gmail_not_connected" || code === "gmail_revoked" || err.status === 401 || err.status === 403) {
        item.status = "pending";
        lastError = err.message;
        campaign.status = "paused";
        stopBatch = true;
      } else if (err.status === 429 || err.retryable) {
        item.status = "pending";
        lastError = err.message;
        stopBatch = true;
      } else {
        item.status = "failed";
        item.error = err.message || "Send failed";
        processed += 1;
      }
      item.updatedAt = Date.now();
    }
  }

  const summary = summarizeItems(items);
  const nextStatus =
    campaign.status === "paused"
      ? "paused"
      : summary.pendingCount === 0
      ? "completed"
      : "active";

  const updatedCampaign = {
    ...campaign,
    ...summary,
    status: nextStatus,
    lastError,
    lastProcessedAt: Date.now(),
    updatedAt: Date.now(),
  };

  await redis.set(keys.campaignItems(sub, campaignId), items);
  await redis.set(keys.campaign(sub, campaignId), updatedCampaign);

  return { campaign: updatedCampaign, items, processedInBatch: processed };
}
