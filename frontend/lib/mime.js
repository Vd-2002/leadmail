import crypto from "crypto";

const EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;

export function hasHeaderInjection(val) {
  return /[\r\n]/.test(String(val || ""));
}

export function parseAddressList(input, { required = false } = {}) {
  const rawItems = Array.isArray(input)
    ? input.map((v) => String(v || "").trim())
    : String(input || "")
        .split(/[,;]+/)
        .map((v) => v.trim());

  const clean = rawItems.filter(Boolean);
  if (required && clean.length === 0) {
    throw Object.assign(new Error("At least one recipient email address is required."), {
      status: 400,
    });
  }

  for (const addr of clean) {
    if (hasHeaderInjection(addr) || !EMAIL_RE.test(addr)) {
      throw Object.assign(new Error(`Invalid email address: ${addr}`), {
        status: 400,
      });
    }
  }
  return Array.from(new Set(clean.map((a) => a.toLowerCase())));
}

export function substituteVariables(text, variables = {}) {
  if (!text || typeof text !== "string") return "";
  if (!variables || typeof variables !== "object") return text;
  return text.replace(/\{\{\s*([a-zA-Z0-9_.\-]+)\s*\}\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(variables, key)) {
      const val = variables[key];
      return val === null || val === undefined ? "" : String(val);
    }
    return match;
  });
}

function encodeHeaderValue(val) {
  const clean = String(val || "").replace(/[\r\n]+/g, " ").trim();
  if (!clean) return "";
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function formatFromHeader(fromName, fromEmail) {
  const cleanName = String(fromName || "").replace(/[\r\n"]+/g, " ").trim();
  if (!cleanName) return fromEmail;
  if (/^[A-Za-z0-9 ._\-]+$/.test(cleanName)) {
    return `${cleanName} <${fromEmail}>`;
  }
  return `${encodeHeaderValue(cleanName)} <${fromEmail}>`;
}

function wrapBase64(b64) {
  return b64.match(/.{1,76}/g)?.join("\r\n") || "";
}

function sanitizeFilename(name) {
  return String(name || "attachment")
    .replace(/[\r\n"\\]+/g, "_")
    .trim() || "attachment";
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function textToBasicHtml(text) {
  const paras = String(text || "")
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px 0;line-height:1.55;">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`)
    .join("");
  return `<!DOCTYPE html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111827;">${paras}</body></html>`;
}

/**
 * Builds an RFC-2822 / MIME email and returns its Base64URL-encoded string
 * ready for Gmail API `users/me/messages/send`.
 */
export function buildMimeBase64Url({
  fromEmail,
  fromName = "",
  to,
  cc = [],
  bcc = [],
  replyTo = "",
  inReplyTo = "",
  references = "",
  subject = "",
  textBody = "",
  htmlBody = "",
  attachments = [],
  unsubscribeUrl = "",
}) {
  const cleanSubject = String(subject || "").replace(/[\r\n]+/g, " ").trim();
  const headers = [
    `From: ${formatFromHeader(fromName, fromEmail)}`,
    `To: ${to.join(", ")}`,
  ];

  if (cc.length > 0) headers.push(`Cc: ${cc.join(", ")}`);
  if (bcc.length > 0) headers.push(`Bcc: ${bcc.join(", ")}`);
  if (replyTo) headers.push(`Reply-To: ${replyTo}`);
  const cleanInReplyTo = String(inReplyTo || "").replace(/[\r\n]+/g, " ").trim();
  const cleanReferences = String(references || "").replace(/[\r\n]+/g, " ").trim();
  if (cleanInReplyTo) headers.push(`In-Reply-To: ${cleanInReplyTo}`);
  if (cleanReferences) headers.push(`References: ${cleanReferences}`);
  headers.push(`Subject: ${encodeHeaderValue(cleanSubject)}`);
  headers.push("MIME-Version: 1.0");

  if (unsubscribeUrl) {
    headers.push(`List-Unsubscribe: <${unsubscribeUrl}>`);
    headers.push("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  }

  let finalText = String(textBody || "");
  let finalHtml = String(htmlBody || "");
  if (unsubscribeUrl) {
    if (!finalText.toLowerCase().includes("unsubscribe")) {
      finalText += `\n\n--\nTo stop receiving emails from us, unsubscribe here: ${unsubscribeUrl}`;
    }
    if (finalHtml && !finalHtml.toLowerCase().includes("unsubscribe")) {
      finalHtml += `<p style="margin-top:20px;font-size:12px;color:#6b7280;">To stop receiving emails from us, <a href="${escapeHtml(unsubscribeUrl)}">unsubscribe here</a>.</p>`;
    }
  }

  const validAttachments = Array.isArray(attachments)
    ? attachments.filter((a) => a && a.filename && a.contentBase64)
    : [];

  const buildBodyPart = () => {
    if (finalHtml) {
      const altBoundary = `=_alt_${crypto.randomBytes(12).toString("hex")}`;
      return [
        `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
        "",
        `--${altBoundary}`,
        'Content-Type: text/plain; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        wrapBase64(Buffer.from(finalText, "utf8").toString("base64")),
        "",
        `--${altBoundary}`,
        'Content-Type: text/html; charset="UTF-8"',
        "Content-Transfer-Encoding: base64",
        "",
        wrapBase64(Buffer.from(finalHtml, "utf8").toString("base64")),
        "",
        `--${altBoundary}--`,
      ].join("\r\n");
    }
    return [
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      wrapBase64(Buffer.from(finalText, "utf8").toString("base64")),
    ].join("\r\n");
  };

  let bodySection;
  if (validAttachments.length > 0) {
    const mixedBoundary = `=_mix_${crypto.randomBytes(12).toString("hex")}`;
    const parts = [
      `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
      "",
      `--${mixedBoundary}`,
      buildBodyPart(),
    ];

    for (const att of validAttachments) {
      const fname = sanitizeFilename(att.filename);
      const ctype = String(att.contentType || "application/octet-stream").replace(/[\r\n]+/g, "");
      const rawB64 = String(att.contentBase64).replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
      parts.push(
        `--${mixedBoundary}`,
        `Content-Type: ${ctype}; name="${fname}"`,
        `Content-Disposition: attachment; filename="${fname}"`,
        "Content-Transfer-Encoding: base64",
        "",
        wrapBase64(rawB64)
      );
    }

    parts.push(`--${mixedBoundary}--`);
    bodySection = parts.join("\r\n");
  } else {
    bodySection = buildBodyPart();
  }

  const fullMime = `${headers.join("\r\n")}\r\n${bodySection}`;
  return Buffer.from(fullMime, "utf8").toString("base64url");
}
