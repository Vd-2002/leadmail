import crypto from "crypto";
import fs from "fs";
import path from "path";
import mysql from "mysql2/promise";
import { getOverrideRedis, keys } from "./redis.js";

let pool = null;
let mysqlRetryAfter = 0;
let schemaEnsured = false;
let ensureSchemaPromise = null;

const MYSQL_CONNECT_TIMEOUT_MS = 20000;
const MYSQL_RETRY_COOLDOWN_MS = 15000;
const LOCAL_STORE_PATH = path.join(process.cwd(), ".data", "leadmail-local.json");

function hasMysqlConfig() {
  return Boolean(
    (process.env.MYSQL_HOST || "").trim() &&
      (process.env.MYSQL_USER || "").trim() &&
      (process.env.MYSQL_DATABASE || "").trim()
  );
}

function readLocalStore() {
  try {
    if (!fs.existsSync(LOCAL_STORE_PATH)) {
      return {
        users: {},
        sessions: {},
        oauthStates: {},
        gmailConnections: {},
        profiles: {},
      };
    }
    const raw = fs.readFileSync(LOCAL_STORE_PATH, "utf8");
    const parsed = JSON.parse(raw || "{}");
    return {
      users: parsed.users || {},
      sessions: parsed.sessions || {},
      oauthStates: parsed.oauthStates || {},
      gmailConnections: parsed.gmailConnections || {},
      profiles: parsed.profiles || {},
    };
  } catch {
    return {
      users: {},
      sessions: {},
      oauthStates: {},
      gmailConnections: {},
      profiles: {},
    };
  }
}

function writeLocalStore(data) {
  const dir = path.dirname(LOCAL_STORE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(data, null, 2), "utf8");
}

async function getPool() {
  if (!hasMysqlConfig() || Date.now() < mysqlRetryAfter) return null;
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.MYSQL_HOST.trim(),
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER.trim(),
      password: process.env.MYSQL_PASSWORD || "",
      database: process.env.MYSQL_DATABASE.trim(),
      waitForConnections: true,
      connectionLimit: 5,
      connectTimeout: MYSQL_CONNECT_TIMEOUT_MS,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
    });
  }
  if (!schemaEnsured) {
    if (!ensureSchemaPromise) {
      ensureSchemaPromise = ensureCoreTables(pool)
        .then(() => {
          schemaEnsured = true;
          mysqlRetryAfter = 0;
        })
        .catch((err) => {
          mysqlRetryAfter = Date.now() + MYSQL_RETRY_COOLDOWN_MS;
          console.warn(
            `[LeadMail DB] MySQL unreachable (${err.code || err.message}); using local fallback store temporarily and retrying in ${MYSQL_RETRY_COOLDOWN_MS / 1000}s`
          );
        })
        .finally(() => {
          ensureSchemaPromise = null;
        });
    }
    await ensureSchemaPromise;
    if (!schemaEnsured) return null;
  }
  return pool;
}

async function ensureCoreTables(dbPool) {
  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS users (
      sub VARCHAR(128) NOT NULL,
      email VARCHAR(255) NOT NULL,
      name VARCHAR(255) NOT NULL DEFAULT '',
      avatar_url TEXT NULL,
      password_hash VARCHAR(255) NULL,
      onboarding_completed TINYINT(1) NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      last_login_at BIGINT NOT NULL,
      PRIMARY KEY (sub),
      UNIQUE KEY uniq_users_email (email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      sid VARCHAR(128) NOT NULL,
      user_sub VARCHAR(128) NOT NULL,
      email VARCHAR(255) NOT NULL,
      name VARCHAR(255) NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL,
      PRIMARY KEY (sid),
      KEY idx_sessions_user_sub (user_sub),
      CONSTRAINT fk_sessions_user FOREIGN KEY (user_sub) REFERENCES users (sub) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS oauth_states (
      state_hash VARCHAR(128) NOT NULL,
      payload_json TEXT NOT NULL,
      expires_at BIGINT NOT NULL,
      PRIMARY KEY (state_hash)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS gmail_connections (
      user_sub VARCHAR(128) NOT NULL,
      email VARCHAR(255) NOT NULL,
      encrypted_refresh_token TEXT NOT NULL,
      encrypted_access_token TEXT NOT NULL,
      access_token_expires_at BIGINT NOT NULL,
      scopes_json TEXT NOT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'disconnected',
      last_error TEXT NULL,
      connected_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (user_sub),
      CONSTRAINT fk_gmail_user FOREIGN KEY (user_sub) REFERENCES users (sub) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS user_profiles (
      user_sub VARCHAR(128) NOT NULL,
      profile_json MEDIUMTEXT NOT NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (user_sub),
      CONSTRAINT fk_profile_user FOREIGN KEY (user_sub) REFERENCES users (sub) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  // Ensure password_hash column exists on pre-existing users tables
  try {
    const [cols] = await dbPool.query("SHOW COLUMNS FROM users LIKE 'password_hash'");
    if (!cols.length) {
      await dbPool.query("ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NULL AFTER avatar_url");
    }
  } catch {
    // Ignore if already present
  }
  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS user_workspaces (
      user_sub VARCHAR(128) NOT NULL,
      file_name VARCHAR(255) NOT NULL DEFAULT '',
      leads_json LONGTEXT NOT NULL,
      stats_json TEXT NOT NULL,
      emails_json LONGTEXT NOT NULL,
      sent_ids_json TEXT NOT NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (user_sub),
      CONSTRAINT fk_workspace_user FOREIGN KEY (user_sub) REFERENCES users (sub) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

export async function getUserBySub(sub) {
  if (!sub) return null;
  const db = await getPool();
  if (db) {
    const [rows] = await db.query(
      "SELECT sub, email, name, avatar_url, onboarding_completed, created_at, updated_at, last_login_at FROM users WHERE sub = ? LIMIT 1",
      [sub]
    );
    if (!rows.length) return null;
    const r = rows[0];
    return {
      sub: r.sub,
      email: r.email,
      name: r.name || "",
      avatarUrl: r.avatar_url || "",
      onboardingCompleted: Boolean(r.onboarding_completed),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
      lastLoginAt: Number(r.last_login_at),
    };
  }
  const store = readLocalStore();
  return store.users[sub] || null;
}

export async function upsertUser({ sub, email, name, avatarUrl }) {
  const now = Date.now();
  const db = await getPool();
  if (db) {
    const existing = await getUserBySub(sub);
    const isNewUser = !existing;
    if (isNewUser) {
      await db.query(
        `INSERT INTO users (sub, email, name, avatar_url, onboarding_completed, created_at, updated_at, last_login_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
        [sub, email, name || "", avatarUrl || "", now, now, now]
      );
    } else {
      await db.query(
        `UPDATE users SET email = ?, name = ?, avatar_url = ?, updated_at = ?, last_login_at = ? WHERE sub = ?`,
        [
          email,
          name || existing.name || "",
          avatarUrl || existing.avatarUrl || "",
          now,
          now,
          sub,
        ]
      );
    }
    const user = await getUserBySub(sub);
    return { user, isNewUser };
  }

  const store = readLocalStore();
  const existing = store.users[sub];
  const isNewUser = !existing;
  const user = {
    sub,
    email,
    name: name || existing?.name || "",
    avatarUrl: avatarUrl || existing?.avatarUrl || "",
    onboardingCompleted: existing ? Boolean(existing.onboardingCompleted) : false,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    lastLoginAt: now,
  };
  store.users[sub] = user;
  writeLocalStore(store);
  return { user, isNewUser };
}

export async function markOnboardingCompleted(sub) {
  const now = Date.now();
  const db = await getPool();
  if (db) {
    await db.query(
      "UPDATE users SET onboarding_completed = 1, updated_at = ? WHERE sub = ?",
      [now, sub]
    );
    return getUserBySub(sub);
  }
  const store = readLocalStore();
  if (store.users[sub]) {
    store.users[sub].onboardingCompleted = true;
    store.users[sub].updatedAt = now;
    writeLocalStore(store);
  }
  return store.users[sub] || null;
}

export async function deleteUserAccount(sub) {
  if (!sub) return;
  const db = await getPool();
  if (db) {
    await db.query("DELETE FROM users WHERE sub = ?", [sub]);
    return;
  }
  const store = readLocalStore();
  delete store.users[sub];
  delete store.gmailConnections[sub];
  delete store.profiles[sub];
  for (const sid of Object.keys(store.sessions)) {
    if (store.sessions[sid]?.sub === sub) delete store.sessions[sid];
  }
  writeLocalStore(store);
}

export async function createSessionRecord({ sid, sub, email, name, createdAt, expiresAt }) {
  const testRedis = getOverrideRedis();
  if (testRedis) {
    await testRedis.set(keys.session(sid), { sid, sub, email, name: name || "", createdAt, expiresAt });
    return;
  }
  const db = await getPool();
  if (db) {
    await db.query(
      "INSERT INTO sessions (sid, user_sub, email, name, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
      [sid, sub, email, name || "", createdAt, expiresAt]
    );
    return;
  }
  const store = readLocalStore();
  store.sessions[sid] = { sid, sub, email, name: name || "", createdAt, expiresAt };
  writeLocalStore(store);
}

export async function getSessionRecord(sid) {
  if (!sid) return null;
  const testRedis = getOverrideRedis();
  if (testRedis) {
    return testRedis.get(keys.session(sid));
  }
  const db = await getPool();
  if (db) {
    const [rows] = await db.query(
      "SELECT sid, user_sub, email, name, created_at, expires_at FROM sessions WHERE sid = ? LIMIT 1",
      [sid]
    );
    if (!rows.length) return null;
    const r = rows[0];
    return {
      sid: r.sid,
      sub: r.user_sub,
      email: r.email,
      name: r.name || "",
      createdAt: Number(r.created_at),
      expiresAt: Number(r.expires_at),
    };
  }
  const store = readLocalStore();
  return store.sessions[sid] || null;
}

export async function deleteSessionRecord(sid) {
  if (!sid) return;
  const db = await getPool();
  if (db) {
    await db.query("DELETE FROM sessions WHERE sid = ?", [sid]);
    return;
  }
  const store = readLocalStore();
  delete store.sessions[sid];
  writeLocalStore(store);
}

export async function saveOAuthState(stateHash, payload, ttlSeconds = 600) {
  const expiresAt = Date.now() + ttlSeconds * 1000;
  const db = await getPool();
  if (db) {
    await db.query(
      "REPLACE INTO oauth_states (state_hash, payload_json, expires_at) VALUES (?, ?, ?)",
      [stateHash, JSON.stringify(payload), expiresAt]
    );
    return;
  }
  const store = readLocalStore();
  store.oauthStates[stateHash] = { payload, expiresAt };
  writeLocalStore(store);
}

export async function consumeOAuthState(stateHash) {
  const now = Date.now();
  const db = await getPool();
  if (db) {
    const [rows] = await db.query(
      "SELECT payload_json, expires_at FROM oauth_states WHERE state_hash = ? LIMIT 1",
      [stateHash]
    );
    await db.query("DELETE FROM oauth_states WHERE state_hash = ?", [stateHash]);
    if (!rows.length) return null;
    if (Number(rows[0].expires_at) < now) return null;
    try {
      return JSON.parse(rows[0].payload_json);
    } catch {
      return null;
    }
  }
  const store = readLocalStore();
  const entry = store.oauthStates[stateHash];
  delete store.oauthStates[stateHash];
  writeLocalStore(store);
  if (!entry || entry.expiresAt < now) return null;
  return entry.payload;
}

export async function getGmailConnection(sub) {
  if (!sub) return null;
  const db = await getPool();
  if (db) {
    const [rows] = await db.query(
      `SELECT user_sub, email, encrypted_refresh_token, encrypted_access_token,
              access_token_expires_at, scopes_json, status, last_error, connected_at, updated_at
       FROM gmail_connections WHERE user_sub = ? LIMIT 1`,
      [sub]
    );
    if (!rows.length) return null;
    const r = rows[0];
    let scopes = [];
    try {
      scopes = JSON.parse(r.scopes_json || "[]");
    } catch {
      scopes = [];
    }
    return {
      sub: r.user_sub,
      email: r.email,
      encryptedRefreshToken: r.encrypted_refresh_token,
      encryptedAccessToken: r.encrypted_access_token,
      accessTokenExpiresAt: Number(r.access_token_expires_at),
      scopes,
      status: r.status,
      lastError: r.last_error || "",
      connectedAt: Number(r.connected_at),
      updatedAt: Number(r.updated_at),
    };
  }
  const store = readLocalStore();
  return store.gmailConnections[sub] || null;
}

export async function saveGmailConnection(sub, conn) {
  const db = await getPool();
  if (db) {
    await db.query(
      `REPLACE INTO gmail_connections
       (user_sub, email, encrypted_refresh_token, encrypted_access_token,
        access_token_expires_at, scopes_json, status, last_error, connected_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sub,
        conn.email,
        conn.encryptedRefreshToken || "",
        conn.encryptedAccessToken || "",
        conn.accessTokenExpiresAt || 0,
        JSON.stringify(conn.scopes || []),
        conn.status || "connected",
        conn.lastError || "",
        conn.connectedAt || Date.now(),
        conn.updatedAt || Date.now(),
      ]
    );
    return;
  }
  const store = readLocalStore();
  store.gmailConnections[sub] = { ...conn, sub };
  writeLocalStore(store);
}

export async function deleteGmailConnection(sub) {
  const db = await getPool();
  if (db) {
    await db.query("DELETE FROM gmail_connections WHERE user_sub = ?", [sub]);
    return;
  }
  const store = readLocalStore();
  delete store.gmailConnections[sub];
  writeLocalStore(store);
}

export async function getUserProfile(sub) {
  if (!sub) return null;
  const testRedis = getOverrideRedis();
  if (testRedis) {
    return testRedis.get(keys.settings(sub));
  }
  const db = await getPool();
  if (db) {
    const [rows] = await db.query(
      "SELECT profile_json FROM user_profiles WHERE user_sub = ? LIMIT 1",
      [sub]
    );
    if (!rows.length) return null;
    try {
      return JSON.parse(rows[0].profile_json);
    } catch {
      return null;
    }
  }
  const store = readLocalStore();
  return store.profiles[sub] || null;
}

export async function saveUserProfile(sub, profile) {
  const testRedis = getOverrideRedis();
  if (testRedis) {
    if (!profile || Object.keys(profile).length === 0) {
      await testRedis.del(keys.settings(sub));
    } else {
      await testRedis.set(keys.settings(sub), profile);
    }
    return;
  }
  const now = Date.now();
  const db = await getPool();
  if (db) {
    await db.query(
      "REPLACE INTO user_profiles (user_sub, profile_json, updated_at) VALUES (?, ?, ?)",
      [sub, JSON.stringify(profile), now]
    );
    return;
  }
  const store = readLocalStore();
  store.profiles[sub] = profile;
  writeLocalStore(store);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

function verifyPasswordHash(password, storedHash) {
  if (!storedHash || !storedHash.startsWith("scrypt:")) return false;
  const [, salt, hex] = storedHash.split(":");
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, "hex");
  const actual = crypto.scryptSync(String(password), salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export async function getUserByEmail(email) {
  const norm = String(email || "").trim().toLowerCase();
  if (!norm) return null;
  const db = await getPool();
  if (db) {
    const [rows] = await db.query(
      "SELECT sub, email, name, avatar_url, password_hash, onboarding_completed, created_at, updated_at, last_login_at FROM users WHERE email = ? LIMIT 1",
      [norm]
    );
    if (!rows.length) return null;
    const r = rows[0];
    return {
      sub: r.sub,
      email: r.email,
      name: r.name || "",
      avatarUrl: r.avatar_url || "",
      passwordHash: r.password_hash || "",
      onboardingCompleted: Boolean(r.onboarding_completed),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
      lastLoginAt: Number(r.last_login_at),
    };
  }
  const store = readLocalStore();
  return Object.values(store.users).find((u) => u.email === norm) || null;
}

export async function registerWithPassword({ email, password, name }) {
  const normEmail = String(email || "").trim().toLowerCase();
  if (!normEmail || !normEmail.includes("@")) {
    throw Object.assign(new Error("Please enter a valid email address."), { status: 400 });
  }
  if (!password || String(password).length < 6) {
    throw Object.assign(new Error("Password must be at least 6 characters."), { status: 400 });
  }

  const existing = await getUserByEmail(normEmail);
  if (existing) {
    if (!existing.passwordHash) {
      const passwordHash = hashPassword(password);
      const now = Date.now();
      const db = await getPool();
      if (db) {
        await db.query(
          "UPDATE users SET password_hash = ?, name = COALESCE(NULLIF(?, ''), name), last_login_at = ?, updated_at = ? WHERE sub = ?",
          [passwordHash, String(name || "").trim(), now, now, existing.sub]
        );
        const user = await getUserBySub(existing.sub);
        return { user, isNewUser: false };
      }
      const store = readLocalStore();
      if (store.users[existing.sub]) {
        store.users[existing.sub].passwordHash = passwordHash;
        store.users[existing.sub].lastLoginAt = now;
        store.users[existing.sub].updatedAt = now;
        writeLocalStore(store);
      }
      return { user: store.users[existing.sub], isNewUser: false };
    }
    throw Object.assign(
      new Error("An account with this email already exists. Please sign in instead."),
      { status: 409 }
    );
  }

  const sub = `local_${crypto.randomBytes(12).toString("hex")}`;
  const passwordHash = hashPassword(password);
  const displayName = String(name || normEmail.split("@")[0]).trim();
  const now = Date.now();

  const db = await getPool();
  if (db) {
    await db.query(
      `INSERT INTO users (sub, email, name, avatar_url, password_hash, onboarding_completed, created_at, updated_at, last_login_at)
       VALUES (?, ?, ?, '', ?, 0, ?, ?, ?)`,
      [sub, normEmail, displayName, passwordHash, now, now, now]
    );
    const user = await getUserBySub(sub);
    return { user, isNewUser: true };
  }

  const store = readLocalStore();
  const user = {
    sub,
    email: normEmail,
    name: displayName,
    avatarUrl: "",
    passwordHash,
    onboardingCompleted: false,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };
  store.users[sub] = user;
  writeLocalStore(store);
  return { user, isNewUser: true };
}

export async function verifyPasswordLogin({ email, password }) {
  const normEmail = String(email || "").trim().toLowerCase();
  if (!normEmail || !password) {
    throw Object.assign(new Error("Email and password are required."), { status: 400 });
  }

  const existing = await getUserByEmail(normEmail);
  if (!existing) {
    throw Object.assign(new Error("Invalid email or password."), { status: 401 });
  }

  const now = Date.now();
  if (!existing.passwordHash) {
    // First-time password setup for an account originally created via Google Sign-In
    const newHash = hashPassword(password);
    const db = await getPool();
    if (db) {
      await db.query(
        "UPDATE users SET password_hash = ?, last_login_at = ?, updated_at = ? WHERE sub = ?",
        [newHash, now, now, existing.sub]
      );
    } else {
      const store = readLocalStore();
      if (store.users[existing.sub]) {
        store.users[existing.sub].passwordHash = newHash;
        store.users[existing.sub].lastLoginAt = now;
        store.users[existing.sub].updatedAt = now;
        writeLocalStore(store);
      }
    }
    return existing;
  }

  if (!verifyPasswordHash(password, existing.passwordHash)) {
    throw Object.assign(new Error("Invalid email or password."), { status: 401 });
  }
  const db = await getPool();
  if (db) {
    await db.query("UPDATE users SET last_login_at = ?, updated_at = ? WHERE sub = ?", [
      now,
      now,
      existing.sub,
    ]);
  } else {
    const store = readLocalStore();
    if (store.users[existing.sub]) {
      store.users[existing.sub].lastLoginAt = now;
      store.users[existing.sub].updatedAt = now;
      writeLocalStore(store);
    }
  }
  return existing;
}

export async function setAccountPassword(sub, password) {
  if (!password || String(password).length < 6) {
    throw Object.assign(new Error("Password must be at least 6 characters."), { status: 400 });
  }
  const passwordHash = hashPassword(password);
  const now = Date.now();
  const db = await getPool();
  if (db) {
    await db.query(
      "UPDATE users SET password_hash = ?, updated_at = ? WHERE sub = ?",
      [passwordHash, now, sub]
    );
    return { ok: true };
  }
  const store = readLocalStore();
  if (store.users[sub]) {
    store.users[sub].passwordHash = passwordHash;
    store.users[sub].updatedAt = now;
    writeLocalStore(store);
  }
  return { ok: true };
}

export async function getUserWorkspace(sub) {
  if (!sub) return null;
  const db = await getPool();
  if (db) {
    const [rows] = await db.query(
      "SELECT file_name, leads_json, stats_json, emails_json, sent_ids_json, updated_at FROM user_workspaces WHERE user_sub = ? LIMIT 1",
      [sub]
    );
    if (!rows.length) return null;
    const r = rows[0];
    try {
      return {
        fileName: r.file_name || "",
        leads: JSON.parse(r.leads_json || "[]"),
        stats: JSON.parse(r.stats_json || "null"),
        emails: JSON.parse(r.emails_json || "{}"),
        sentIds: JSON.parse(r.sent_ids_json || "{}"),
        updatedAt: Number(r.updated_at),
      };
    } catch {
      return null;
    }
  }
  const store = readLocalStore();
  return store.workspaces?.[sub] || null;
}

export async function saveUserWorkspace(sub, { fileName, leads, stats, emails, sentIds }) {
  if (!sub) return;
  const now = Date.now();
  const db = await getPool();
  if (db) {
    await db.query(
      `REPLACE INTO user_workspaces
       (user_sub, file_name, leads_json, stats_json, emails_json, sent_ids_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        sub,
        String(fileName || "").slice(0, 255),
        JSON.stringify(leads || []),
        JSON.stringify(stats || null),
        JSON.stringify(emails || {}),
        JSON.stringify(sentIds || {}),
        now,
      ]
    );
    return { ok: true, updatedAt: now };
  }
  const store = readLocalStore();
  store.workspaces = store.workspaces || {};
  store.workspaces[sub] = {
    fileName: String(fileName || ""),
    leads: leads || [],
    stats: stats || null,
    emails: emails || {},
    sentIds: sentIds || {},
    updatedAt: now,
  };
  writeLocalStore(store);
  return { ok: true, updatedAt: now };
}

export async function clearUserWorkspace(sub) {
  if (!sub) return;
  const db = await getPool();
  if (db) {
    await db.query("DELETE FROM user_workspaces WHERE user_sub = ?", [sub]);
    return { ok: true };
  }
  const store = readLocalStore();
  if (store.workspaces) {
    delete store.workspaces[sub];
    writeLocalStore(store);
  }
  return { ok: true };
}
