import crypto from "crypto";

const HKDF_SALT = Buffer.from("leadmail-token-encryption-v1", "utf8");
const HKDF_INFO = Buffer.from("aes-256-gcm-refresh-token", "utf8");

function getEncryptionKey() {
  const raw = (process.env.TOKEN_ENCRYPTION_KEY || "").trim();
  if (!raw || raw.length < 16) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY is missing or invalid (minimum 16 characters required)."
    );
  }
  return Buffer.from(
    crypto.hkdfSync("sha256", Buffer.from(raw, "utf8"), HKDF_SALT, HKDF_INFO, 32)
  );
}

function getSessionSecret() {
  const secret = (process.env.SESSION_SECRET || "").trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      "SESSION_SECRET is missing or invalid (minimum 16 characters required)."
    );
  }
  return secret;
}

export function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest("hex");
}

/**
 * Encrypts a token using AES-256-GCM with a fresh random 12-byte IV and
 * binds the ciphertext to the owner's Google `sub` via AAD.
 */
export function encryptToken(plaintext, sub) {
  if (!plaintext) {
    throw new Error("Cannot encrypt an empty token.");
  }
  if (!sub) {
    throw new Error("Cannot encrypt token without a user identifier.");
  }
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(String(sub), "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(String(plaintext), "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${authTag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

/**
 * Decrypts a token encrypted by encryptToken, verifying the GCM tag and `sub` AAD.
 */
export function decryptToken(packed, sub) {
  if (!packed || typeof packed !== "string" || !packed.startsWith("v1.")) {
    throw new Error("Invalid encrypted token format.");
  }
  if (!sub) {
    throw new Error("Cannot decrypt token without a user identifier.");
  }
  const parts = packed.split(".");
  if (parts.length !== 4) {
    throw new Error("Malformed encrypted token payload.");
  }
  const [, ivB64, tagB64, ctB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, "base64url");
  const authTag = Buffer.from(tagB64, "base64url");
  const ciphertext = Buffer.from(ctB64, "base64url");

  if (iv.length !== 12 || authTag.length !== 16) {
    throw new Error("Invalid encrypted token parameters.");
  }

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(String(sub), "utf8"));
  decipher.setAuthTag(authTag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plain.toString("utf8");
}

export function signSessionCookie(payload) {
  const secret = getSessionSecret();
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifySessionCookie(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    return null;
  }
  const idx = token.indexOf(".");
  const body = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  if (!body || !sig) return null;

  let secret;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(body)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!parsed?.sid || !parsed?.sub) return null;
    if (parsed.exp && Date.now() > Number(parsed.exp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function deriveCsrfToken(sessionId) {
  const secret = getSessionSecret();
  return crypto
    .createHmac("sha256", secret)
    .update(`csrf:${sessionId}`)
    .digest("base64url");
}

export function constantTimeEquals(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
