import { getPool } from "./db.js";

export const DEFAULT_FOLLOWUP_SETTINGS = {
  first_followup_days: 3,
  second_followup_days: 7,
  max_followups: 2,
};

export const ALLOWED_CONVERSATION_STATUSES = new Set([
  "awaiting_reply",
  "replied",
  "followup_due",
  "followup_sent",
  "closed",
  "unsubscribed",
]);

function parseJsonSafe(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "object") return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function toIsoUtc(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const s = String(val);
  return s.endsWith("Z") ? s : `${s.replace(" ", "T")}Z`;
}

function mapConversation(r) {
  return {
    id: Number(r.id),
    user_id: r.user_id,
    gmail_thread_id: r.gmail_thread_id || "",
    recipient_email: r.recipient_email || "",
    recipient_name: r.recipient_name || "",
    company_name: r.company_name || "",
    company_website: r.company_website || "",
    company_snapshot: parseJsonSafe(r.company_snapshot, null),
    subject: r.subject || "",
    conversation_status: r.conversation_status || "awaiting_reply",
    followup_count: Number(r.followup_count || 0),
    next_followup_at: toIsoUtc(r.next_followup_at),
    last_message_at: toIsoUtc(r.last_message_at),
    last_sent_at: toIsoUtc(r.last_sent_at),
    last_received_at: toIsoUtc(r.last_received_at),
    last_reply_preview: r.last_reply_preview || "",
    unread_count: Number(r.unread_count || 0),
    last_rfc_message_id: r.last_rfc_message_id || "",
    last_references: r.last_references || "",
    created_at: toIsoUtc(r.created_at),
    updated_at: toIsoUtc(r.updated_at),
  };
}

function mapMessage(r) {
  return {
    id: Number(r.id),
    user_id: r.user_id,
    conversation_id: Number(r.conversation_id),
    gmail_message_id: r.gmail_message_id || "",
    gmail_thread_id: r.gmail_thread_id || "",
    rfc_message_id: r.rfc_message_id || "",
    in_reply_to: r.in_reply_to || "",
    direction: r.direction,
    sender_email: r.sender_email || "",
    recipient_email: r.recipient_email || "",
    subject: r.subject || "",
    body_text: r.body_text || "",
    body_html: r.body_html || "",
    sent_at: toIsoUtc(r.sent_at),
    received_at: toIsoUtc(r.received_at),
    is_read: Boolean(r.is_read),
    message_type: r.message_type || "initial",
    is_auto_reply: Boolean(r.is_auto_reply),
    created_at: toIsoUtc(r.created_at),
  };
}

function requireDb(db) {
  if (!db) {
    throw Object.assign(
      new Error("MySQL database is currently unavailable."),
      { status: 503 }
    );
  }
  return db;
}

// ==============================================================================
// Follow-up settings (stored in user_profiles.followup_settings_json)
// ==============================================================================

export async function getFollowupSettings(userId) {
  const db = requireDb(await getPool());
  const [rows] = await db.query(
    "SELECT followup_settings_json FROM user_profiles WHERE user_sub = ? LIMIT 1",
    [userId]
  );
  if (!rows.length || !rows[0].followup_settings_json) {
    return { ...DEFAULT_FOLLOWUP_SETTINGS };
  }
  const saved = parseJsonSafe(rows[0].followup_settings_json, {});
  return {
    first_followup_days: clampInt(saved.first_followup_days, 1, 60, 3),
    second_followup_days: clampInt(saved.second_followup_days, 1, 90, 7),
    max_followups: clampInt(saved.max_followups, 1, 10, 2),
  };
}

export async function saveFollowupSettings(userId, raw = {}) {
  const db = requireDb(await getPool());
  const clean = {
    first_followup_days: clampInt(raw.first_followup_days, 1, 60, 3),
    second_followup_days: clampInt(raw.second_followup_days, 1, 90, 7),
    max_followups: clampInt(raw.max_followups, 1, 10, 2),
  };
  const json = JSON.stringify(clean);
  const now = Date.now();
  await db.query(
    `INSERT INTO user_profiles (user_sub, profile_json, followup_settings_json, updated_at)
     VALUES (?, '{}', ?, ?)
     ON DUPLICATE KEY UPDATE
       followup_settings_json = VALUES(followup_settings_json),
       updated_at = VALUES(updated_at)`,
    [userId, json, now]
  );
  return clean;
}

function clampInt(val, min, max, fallback) {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

// ==============================================================================
// Permanent conversations & sent message recording
// ==============================================================================

export async function recordSentEmail({
  userId,
  conversationId = null,
  gmailMessageId,
  gmailThreadId,
  rfcMessageId = "",
  inReplyTo = "",
  references = "",
  senderEmail,
  recipientEmail,
  recipientName = "",
  companyName = "",
  companyWebsite = "",
  companySnapshot = null,
  subject = "",
  bodyText = "",
  bodyHtml = "",
  messageType = "initial", // initial | reply | followup
}) {
  const db = requireDb(await getPool());
  const settings = await getFollowupSettings(userId);
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("SET time_zone = '+00:00'");

    let targetConvId = conversationId ? Number(conversationId) : null;
    let existing = null;

    if (targetConvId) {
      const [rows] = await conn.query(
        "SELECT * FROM email_conversations WHERE id = ? AND user_id = ? LIMIT 1",
        [targetConvId, userId]
      );
      existing = rows[0] || null;
    } else if (gmailThreadId) {
      const [rows] = await conn.query(
        "SELECT * FROM email_conversations WHERE user_id = ? AND gmail_thread_id = ? LIMIT 1",
        [userId, String(gmailThreadId)]
      );
      existing = rows[0] || null;
      if (existing) targetConvId = Number(existing.id);
    }

    const normRecipient = String(recipientEmail || "").trim().toLowerCase();
    const normSender = String(senderEmail || "").trim().toLowerCase();
    const nextRef = [references || existing?.last_references || "", rfcMessageId]
      .filter(Boolean)
      .join(" ")
      .trim()
      .slice(-2000);

    if (!existing) {
      const [ins] = await conn.query(
        `INSERT INTO email_conversations
         (user_id, gmail_thread_id, recipient_email, recipient_name, company_name, company_website,
          company_snapshot, subject, conversation_status, followup_count, next_followup_at,
          last_message_at, last_sent_at, unread_count, last_rfc_message_id, last_references,
          created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_reply', 0,
                 DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY),
                 UTC_TIMESTAMP(), UTC_TIMESTAMP(), 0, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
        [
          userId,
          gmailThreadId || null,
          normRecipient,
          String(recipientName || "").slice(0, 255),
          String(companyName || "").slice(0, 255),
          companyWebsite ? String(companyWebsite).slice(0, 512) : null,
          companySnapshot ? JSON.stringify(companySnapshot) : null,
          String(subject || "").slice(0, 500),
          settings.first_followup_days,
          rfcMessageId ? String(rfcMessageId).slice(0, 512) : null,
          nextRef || null,
        ]
      );
      targetConvId = Number(ins.insertId);
    } else {
      const nextFollowupCount =
        messageType === "followup"
          ? Number(existing.followup_count || 0) + 1
          : Number(existing.followup_count || 0);

      let nextStatus = existing.conversation_status;
      if (messageType === "followup") {
        nextStatus = "followup_sent";
      } else if (messageType === "reply") {
        // After replying to an incoming message, keep as replied or awaiting_reply
        nextStatus = "awaiting_reply";
      } else if (!existing.conversation_status || existing.conversation_status === "followup_due") {
        nextStatus = "awaiting_reply";
      }

      const canScheduleMore = nextFollowupCount < settings.max_followups;
      const delayDays =
        nextFollowupCount === 0
          ? settings.first_followup_days
          : settings.second_followup_days;

      await conn.query(
        `UPDATE email_conversations
         SET gmail_thread_id = COALESCE(NULLIF(?, ''), gmail_thread_id),
             conversation_status = ?,
             followup_count = ?,
             next_followup_at = ${
               canScheduleMore
                 ? "DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY)"
                 : "NULL"
             },
             last_message_at = UTC_TIMESTAMP(),
             last_sent_at = UTC_TIMESTAMP(),
             last_rfc_message_id = COALESCE(NULLIF(?, ''), last_rfc_message_id),
             last_references = COALESCE(NULLIF(?, ''), last_references),
             updated_at = UTC_TIMESTAMP()
         WHERE id = ? AND user_id = ?`,
        canScheduleMore
          ? [
              gmailThreadId || "",
              nextStatus,
              nextFollowupCount,
              delayDays,
              rfcMessageId || "",
              nextRef || "",
              targetConvId,
              userId,
            ]
          : [
              gmailThreadId || "",
              nextStatus,
              nextFollowupCount,
              rfcMessageId || "",
              nextRef || "",
              targetConvId,
              userId,
            ]
      );
    }

    // Insert outgoing message (deduped by user_id + gmail_message_id)
    await conn.query(
      `INSERT IGNORE INTO email_messages
       (user_id, conversation_id, gmail_message_id, gmail_thread_id, rfc_message_id, in_reply_to,
        direction, sender_email, recipient_email, subject, body_text, body_html,
        sent_at, is_read, message_type, is_auto_reply, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'outgoing', ?, ?, ?, ?, ?, UTC_TIMESTAMP(), 1, ?, 0, UTC_TIMESTAMP())`,
      [
        userId,
        targetConvId,
        gmailMessageId || null,
        gmailThreadId || null,
        rfcMessageId || null,
        inReplyTo || null,
        normSender,
        normRecipient,
        String(subject || "").slice(0, 500),
        String(bodyText || ""),
        bodyHtml ? String(bodyHtml) : null,
        messageType,
      ]
    );

    await conn.commit();
    return getConversationWithMessages(userId, targetConvId);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ==============================================================================
// Queries for Sent Emails, Inbox, Follow-ups, and Dashboard
// ==============================================================================

export async function listConversations(
  userId,
  {
    view = "sent", // sent | inbox | followups | all
    status = "all",
    search = "",
    unreadOnly = false,
    dateFrom = "",
    dateTo = "",
    sortBy = "last_message_at",
    sortDir = "desc",
    page = 1,
    limit = 25,
  } = {}
) {
  const db = requireDb(await getPool());
  const conditions = ["c.user_id = ?"];
  const params = [userId];

  if (view === "inbox") {
    conditions.push("c.last_received_at IS NOT NULL");
    if (unreadOnly) conditions.push("c.unread_count > 0");
  } else if (view === "sent") {
    conditions.push("c.last_sent_at IS NOT NULL");
  } else if (view === "followups") {
    conditions.push(
      "c.conversation_status IN ('awaiting_reply', 'followup_due', 'followup_sent')"
    );
  }

  if (status && status !== "all") {
    if (status === "followup_due") {
      conditions.push(
        "c.conversation_status IN ('awaiting_reply', 'followup_due', 'followup_sent') AND c.next_followup_at IS NOT NULL AND c.next_followup_at <= UTC_TIMESTAMP()"
      );
    } else if (ALLOWED_CONVERSATION_STATUSES.has(status)) {
      conditions.push("c.conversation_status = ?");
      params.push(status);
    }
  }

  const q = String(search || "").trim();
  if (q) {
    const like = `%${q}%`;
    conditions.push(
      "(c.recipient_email LIKE ? OR c.recipient_name LIKE ? OR c.company_name LIKE ? OR c.subject LIKE ?)"
    );
    params.push(like, like, like, like);
  }

  if (dateFrom) {
    conditions.push("c.last_message_at >= ?");
    params.push(`${dateFrom} 00:00:00`);
  }
  if (dateTo) {
    conditions.push("c.last_message_at <= ?");
    params.push(`${dateTo} 23:59:59`);
  }

  const sortColumns = {
    last_message_at: "c.last_message_at",
    last_sent_at: "c.last_sent_at",
    last_received_at: "c.last_received_at",
    company_name: "c.company_name",
    followup_count: "c.followup_count",
    next_followup_at: "c.next_followup_at",
  };
  const orderCol = sortColumns[sortBy] || "c.last_message_at";
  const orderDir = String(sortDir).toLowerCase() === "asc" ? "ASC" : "DESC";

  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 25));
  const offset = (safePage - 1) * safeLimit;
  const whereSql = conditions.join(" AND ");

  const [countResult, dataResult] = await Promise.all([
    db.query(`SELECT COUNT(*) AS total FROM email_conversations c WHERE ${whereSql}`, params),
    db.query(
      `SELECT c.id, c.user_id, c.gmail_thread_id, c.recipient_email, c.recipient_name,
              c.company_name, c.company_website, c.subject, c.conversation_status,
              c.followup_count, c.next_followup_at, c.last_message_at, c.last_sent_at,
              c.last_received_at, c.last_reply_preview, c.unread_count, c.created_at, c.updated_at
       FROM email_conversations c
       WHERE ${whereSql}
       ORDER BY ${orderCol} ${orderDir}
       LIMIT ? OFFSET ?`,
      [...params, safeLimit, offset]
    ),
  ]);
  const total = Number(countResult[0][0]?.total || 0);
  const rows = dataResult[0];

  return {
    conversations: rows.map(mapConversation),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}

export async function getConversationWithMessages(userId, conversationId) {
  const numId = Number(conversationId);
  if (!userId || !Number.isFinite(numId) || numId <= 0) return null;
  const db = requireDb(await getPool());

  const [convResult, msgResult] = await Promise.all([
    db.query("SELECT * FROM email_conversations WHERE id = ? AND user_id = ? LIMIT 1", [
      numId,
      userId,
    ]),
    db.query(
      `SELECT * FROM email_messages
       WHERE conversation_id = ? AND user_id = ?
       ORDER BY COALESCE(sent_at, received_at, created_at) ASC, id ASC`,
      [numId, userId]
    ),
  ]);
  const convRows = convResult[0];
  if (!convRows.length) return null;
  const msgRows = msgResult[0];

  return {
    conversation: mapConversation(convRows[0]),
    messages: msgRows.map(mapMessage),
  };
}

export async function getUnreadReplyCount(userId) {
  const db = await getPool();
  if (!db) return 0;
  const [rows] = await db.query(
    "SELECT COALESCE(SUM(unread_count), 0) AS unread FROM email_conversations WHERE user_id = ?",
    [userId]
  );
  return Number(rows[0]?.unread || 0);
}

export async function setConversationReadState(userId, conversationId, isRead) {
  const numId = Number(conversationId);
  const db = requireDb(await getPool());
  if (isRead) {
    await db.query(
      "UPDATE email_messages SET is_read = 1 WHERE conversation_id = ? AND user_id = ? AND direction = 'incoming'",
      [numId, userId]
    );
    await db.query(
      "UPDATE email_conversations SET unread_count = 0, updated_at = UTC_TIMESTAMP() WHERE id = ? AND user_id = ?",
      [numId, userId]
    );
  } else {
    const [latest] = await db.query(
      "SELECT id FROM email_messages WHERE conversation_id = ? AND user_id = ? AND direction = 'incoming' ORDER BY id DESC LIMIT 1",
      [numId, userId]
    );
    if (latest.length) {
      await db.query("UPDATE email_messages SET is_read = 0 WHERE id = ?", [
        latest[0].id,
      ]);
    }
    await db.query(
      "UPDATE email_conversations SET unread_count = GREATEST(1, unread_count), updated_at = UTC_TIMESTAMP() WHERE id = ? AND user_id = ?",
      [numId, userId]
    );
  }
  return getConversationWithMessages(userId, numId);
}

export async function setConversationStatus(userId, conversationId, status) {
  if (!ALLOWED_CONVERSATION_STATUSES.has(status)) {
    throw Object.assign(new Error(`Invalid status: ${status}`), { status: 400 });
  }
  const numId = Number(conversationId);
  const db = requireDb(await getPool());
  const clearFollowup =
    status === "closed" || status === "unsubscribed" || status === "replied";
  await db.query(
    `UPDATE email_conversations
     SET conversation_status = ?,
         ${clearFollowup ? "next_followup_at = NULL," : ""}
         updated_at = UTC_TIMESTAMP()
     WHERE id = ? AND user_id = ?`,
    [status, numId, userId]
  );
  return getConversationWithMessages(userId, numId);
}

export async function deleteConversation(userId, conversationId) {
  const numId = Number(conversationId);
  const db = requireDb(await getPool());
  const [res] = await db.query(
    "DELETE FROM email_conversations WHERE id = ? AND user_id = ?",
    [numId, userId]
  );
  return Number(res.affectedRows || 0);
}

export async function getDashboardStats(userId) {
  const db = requireDb(await getPool());
  const [
    [companyRows],
    [msgStatsRows],
    [convStats],
    [activityRows],
  ] = await Promise.all([
    db.query(
      "SELECT COUNT(*) AS cnt FROM companies WHERE user_id = ? AND expires_at > UTC_TIMESTAMP()",
      [userId]
    ),
    db.query(
      `SELECT
         COUNT(*) AS total_sent,
         SUM(CASE WHEN message_type = 'followup' THEN 1 ELSE 0 END) AS followups_sent
       FROM email_messages
       WHERE user_id = ? AND direction = 'outgoing'`,
      [userId]
    ),
    db.query(
      `SELECT
         SUM(CASE WHEN conversation_status = 'replied' OR last_received_at IS NOT NULL THEN 1 ELSE 0 END) AS replied,
         COALESCE(SUM(unread_count), 0) AS unread_replies,
         SUM(CASE WHEN conversation_status = 'awaiting_reply' THEN 1 ELSE 0 END) AS awaiting_reply,
         SUM(CASE WHEN conversation_status IN ('awaiting_reply','followup_due','followup_sent')
                   AND next_followup_at IS NOT NULL AND next_followup_at <= UTC_TIMESTAMP() THEN 1 ELSE 0 END) AS followups_due,
         SUM(CASE WHEN conversation_status = 'closed' THEN 1 ELSE 0 END) AS closed
       FROM email_conversations
       WHERE user_id = ?`,
      [userId]
    ),
    db.query(
      `SELECT m.id, m.conversation_id, m.direction, m.message_type, m.subject,
              m.sender_email, m.recipient_email, m.created_at,
              c.company_name, c.conversation_status
       FROM email_messages m
       JOIN email_conversations c ON c.id = m.conversation_id
       WHERE m.user_id = ?
       ORDER BY m.id DESC
       LIMIT 12`,
      [userId]
    ),
  ]);

  const ms = msgStatsRows[0] || {};
  const cs = convStats[0] || {};
  return {
    importedCompanies: Number(companyRows[0]?.cnt || 0),
    totalEmailsSent: Number(ms.total_sent || 0),
    repliesReceived: Number(cs.replied || 0),
    unreadReplies: Number(cs.unread_replies || 0),
    awaitingReply: Number(cs.awaiting_reply || 0),
    followupsDue: Number(cs.followups_due || 0),
    followupsSent: Number(ms.followups_sent || 0),
    closedConversations: Number(cs.closed || 0),
    recentActivity: activityRows.map((r) => ({
      id: Number(r.id),
      conversation_id: Number(r.conversation_id),
      event:
        r.direction === "incoming"
          ? "reply_received"
          : r.message_type === "followup"
          ? "followup_sent"
          : "email_sent",
      company_name: r.company_name || "",
      email: r.direction === "incoming" ? r.sender_email : r.recipient_email,
      subject: r.subject || "",
      created_at: toIsoUtc(r.created_at),
    })),
  };
}

// ==============================================================================
// Follow-up eligibility & Gmail sync helpers
// ==============================================================================

export async function getEligibleFollowups(userId, { includeNotDue = false } = {}) {
  const db = requireDb(await getPool());
  const dueClause = includeNotDue
    ? ""
    : "AND c.next_followup_at IS NOT NULL AND c.next_followup_at <= UTC_TIMESTAMP()";

  const [settings, [rows]] = await Promise.all([
    getFollowupSettings(userId),
    db.query(
      `SELECT c.id, c.user_id, c.gmail_thread_id, c.recipient_email, c.recipient_name,
              c.company_name, c.company_website, c.subject, c.conversation_status,
              c.followup_count, c.next_followup_at, c.last_message_at, c.last_sent_at,
              c.last_received_at, c.last_reply_preview, c.unread_count, c.created_at, c.updated_at
       FROM email_conversations c
       WHERE c.user_id = ?
         AND c.conversation_status IN ('awaiting_reply', 'followup_due', 'followup_sent')
         AND c.last_received_at IS NULL
         ${dueClause}
       ORDER BY COALESCE(c.next_followup_at, c.last_sent_at) ASC`,
      [userId]
    ),
  ]);

  return {
    settings,
    conversations: rows
      .filter((r) => Number(r.followup_count || 0) < settings.max_followups)
      .map(mapConversation),
  };
}

export async function getTrackedThreadsForSync(userId, limit = 50) {
  const db = requireDb(await getPool());
  const [rows] = await db.query(
    `SELECT *
     FROM email_conversations
     WHERE user_id = ?
       AND gmail_thread_id IS NOT NULL
       AND gmail_thread_id <> ''
       AND conversation_status NOT IN ('closed', 'unsubscribed')
     ORDER BY last_message_at DESC
     LIMIT ?`,
    [userId, Math.max(1, Math.min(200, Number(limit) || 50))]
  );
  return rows.map(mapConversation);
}

export async function recordSyncedMessage(userId, conversation, msg) {
  const db = requireDb(await getPool());
  const [res] = await db.query(
    `INSERT IGNORE INTO email_messages
     (user_id, conversation_id, gmail_message_id, gmail_thread_id, rfc_message_id, in_reply_to,
      direction, sender_email, recipient_email, subject, body_text, body_html,
      sent_at, received_at, is_read, message_type, is_auto_reply, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
    [
      userId,
      conversation.id,
      msg.gmailMessageId,
      msg.gmailThreadId,
      msg.rfcMessageId || null,
      msg.inReplyTo || null,
      msg.direction,
      msg.senderEmail,
      msg.recipientEmail,
      String(msg.subject || "").slice(0, 500),
      String(msg.bodyText || ""),
      msg.bodyHtml || null,
      msg.direction === "outgoing" ? msg.dateSql || null : null,
      msg.direction === "incoming" ? msg.dateSql || null : null,
      msg.direction === "incoming" ? 0 : 1,
      msg.messageType || "reply",
      msg.isAutoReply ? 1 : 0,
    ]
  );

  if (!res.affectedRows) return false;

  if (msg.direction === "incoming" && !msg.isAutoReply) {
    const preview = String(msg.bodyText || "").replace(/\s+/g, " ").trim().slice(0, 240);
    const nextRefs = [conversation.last_references || "", msg.rfcMessageId || ""]
      .filter(Boolean)
      .join(" ")
      .trim()
      .slice(-2000);
    await db.query(
      `UPDATE email_conversations
       SET conversation_status = 'replied',
           next_followup_at = NULL,
           last_received_at = COALESCE(?, UTC_TIMESTAMP()),
           last_message_at = GREATEST(last_message_at, COALESCE(?, UTC_TIMESTAMP())),
           last_reply_preview = ?,
           unread_count = unread_count + 1,
           last_rfc_message_id = COALESCE(NULLIF(?, ''), last_rfc_message_id),
           last_references = COALESCE(NULLIF(?, ''), last_references),
           updated_at = UTC_TIMESTAMP()
       WHERE id = ? AND user_id = ?`,
      [
        msg.dateSql || null,
        msg.dateSql || null,
        preview,
        msg.rfcMessageId || "",
        nextRefs || "",
        conversation.id,
        userId,
      ]
    );
  }
  return true;
}

export async function updateLastSyncTimestamp(userId) {
  const db = await getPool();
  if (!db) return;
  await db.query(
    "UPDATE gmail_connections SET last_sync_at = UTC_TIMESTAMP() WHERE user_sub = ?",
    [userId]
  );
}

export async function getLastSyncTimestamp(userId) {
  const db = await getPool();
  if (!db) return null;
  const [rows] = await db.query(
    "SELECT last_sync_at FROM gmail_connections WHERE user_sub = ? LIMIT 1",
    [userId]
  );
  return rows.length ? toIsoUtc(rows[0].last_sync_at) : null;
}

export async function recordFollowupJob({
  userId,
  conversationId,
  status = "sent",
  draftSubject = "",
  draftBody = "",
  errorMessage = "",
}) {
  const db = requireDb(await getPool());
  const isDone = status === "sent" || status === "failed" || status === "skipped" || status === "cancelled";
  await db.query(
    `INSERT INTO followup_jobs
     (user_id, conversation_id, scheduled_at, status, draft_subject, draft_body, attempt_count, error_message, created_at, completed_at)
     VALUES (?, ?, UTC_TIMESTAMP(), ?, ?, ?, 1, ?, UTC_TIMESTAMP(), ${isDone ? "UTC_TIMESTAMP()" : "NULL"})`,
    [
      userId,
      conversationId,
      status,
      draftSubject ? String(draftSubject).slice(0, 500) : null,
      draftBody ? String(draftBody) : null,
      errorMessage ? String(errorMessage).slice(0, 1000) : null,
    ]
  );
}
