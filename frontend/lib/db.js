import crypto from "crypto";
import fs from "fs";
import path from "path";
import mysql from "mysql2/promise";
import { getOverrideRedis, keys } from "./redis.js";

let mysqlRetryAfter = 0;
let schemaEnsured = false;
let ensureSchemaPromise = null;

const MYSQL_CONNECT_TIMEOUT_MS = 15000;
const MYSQL_RETRY_COOLDOWN_MS = 15000;
const LOCAL_STORE_PATH = path.join(process.cwd(), ".data", "mailcompass-local.json");
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

function getMysqlConfig() {
  const host = (process.env.MYSQL_HOST || process.env.DB_HOST || "").trim();
  const port = Number(process.env.MYSQL_PORT || process.env.DB_PORT || 3306);
  const user = (process.env.MYSQL_USER || process.env.DB_USER || "").trim();
  const password = process.env.MYSQL_PASSWORD ?? process.env.DB_PASSWORD ?? "";
  const database = (process.env.MYSQL_DATABASE || process.env.DB_NAME || "").trim();
  const isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1";
  const sslEnv = String(process.env.MYSQL_SSL || process.env.DB_SSL || "").trim().toLowerCase();
  const useSsl = sslEnv === "false" ? false : sslEnv === "true" ? true : !isLocal;
  const rejectUnauthorized = sslEnv === "strict";
  return { host, port, user, password, database, useSsl, rejectUnauthorized };
}

function hasMysqlConfig() {
  const cfg = getMysqlConfig();
  return Boolean(cfg.host && cfg.user && cfg.database);
}

function readLocalStore() {
  if (IS_SERVERLESS) {
    throw Object.assign(
      new Error("MySQL database is not configured or unreachable. Set MYSQL_HOST, MYSQL_PORT, MYSQL_DATABASE, MYSQL_USER, and MYSQL_PASSWORD."),
      { status: 503 }
    );
  }
  try {
    if (!fs.existsSync(LOCAL_STORE_PATH)) {
      return {
        users: {},
        sessions: {},
        oauthStates: {},
        gmailConnections: {},
        profiles: {},
        companies: [],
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
      companies: Array.isArray(parsed.companies) ? parsed.companies : [],
    };
  } catch {
    return {
      users: {},
      sessions: {},
      oauthStates: {},
      gmailConnections: {},
      profiles: {},
      companies: [],
    };
  }
}

function writeLocalStore(data) {
  if (IS_SERVERLESS) {
    throw Object.assign(
      new Error("MySQL database is not configured or unreachable on serverless hosting."),
      { status: 503 }
    );
  }
  const dir = path.dirname(LOCAL_STORE_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(data, null, 2), "utf8");
}

export async function getPool() {
  if (!hasMysqlConfig() || Date.now() < mysqlRetryAfter) return null;
  if (!globalThis.__mailcompassMysqlPool) {
    const cfg = getMysqlConfig();
    globalThis.__mailcompassMysqlPool = mysql.createPool({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      database: cfg.database,
      waitForConnections: true,
      connectionLimit: 8,
      maxIdle: 6,
      idleTimeout: 60000,
      connectTimeout: MYSQL_CONNECT_TIMEOUT_MS,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      timezone: "Z",
      ...(cfg.useSsl ? { ssl: { rejectUnauthorized: cfg.rejectUnauthorized } } : {}),
    });
  }
  const dbPool = globalThis.__mailcompassMysqlPool;

  // Skip expensive sequential DDL checks on every cold start once schema is migrated.
  // Set MYSQL_AUTO_ENSURE_SCHEMA=true only for fresh unmigrated databases.
  if (process.env.MYSQL_AUTO_ENSURE_SCHEMA === "true" && !schemaEnsured) {
    if (!ensureSchemaPromise) {
      ensureSchemaPromise = ensureCoreTables(dbPool)
        .then(() => {
          schemaEnsured = true;
          mysqlRetryAfter = 0;
        })
        .catch((err) => {
          mysqlRetryAfter = Date.now() + MYSQL_RETRY_COOLDOWN_MS;
          console.warn(
            `[MailCompass DB] MySQL unreachable (${err.code || err.message}); retrying in ${MYSQL_RETRY_COOLDOWN_MS / 1000}s`
          );
        })
        .finally(() => {
          ensureSchemaPromise = null;
        });
    }
    await ensureSchemaPromise;
    if (!schemaEnsured) return null;
  }
  return dbPool;
}

export async function isMysqlConnected() {
  const db = await getPool();
  return Boolean(db);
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
    CREATE TABLE IF NOT EXISTS companies (
      id BIGINT NOT NULL AUTO_INCREMENT,
      user_id VARCHAR(128) NOT NULL,
      company_name VARCHAR(255) NOT NULL DEFAULT '',
      email VARCHAR(255) NOT NULL DEFAULT '',
      website VARCHAR(512) NULL,
      contact_name VARCHAR(255) NULL,
      address VARCHAR(512) NULL,
      additional_data JSON NULL,
      generated_subject VARCHAR(500) NULL,
      generated_email LONGTEXT NULL,
      generated_meta JSON NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'imported',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL,
      PRIMARY KEY (id),
      KEY idx_companies_user_id (user_id),
      KEY idx_companies_expires_at (expires_at),
      KEY idx_companies_user_expires (user_id, expires_at),
      KEY idx_companies_user_email (user_id, email),
      CONSTRAINT fk_companies_user FOREIGN KEY (user_id) REFERENCES users (sub) ON DELETE CASCADE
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
  const normEmail = String(email || "").trim().toLowerCase();
  const db = await getPool();
  if (db) {
    // 1. Check strictly by stable Google account ID (OIDC sub) first
    const existingBySub = await getUserBySub(sub);
    if (existingBySub) {
      await db.query(
        `UPDATE users
         SET email = ?, name = ?, avatar_url = ?, updated_at = ?, last_login_at = ?
         WHERE sub = ?`,
        [
          normEmail || existingBySub.email,
          name || existingBySub.name || "",
          avatarUrl || existingBySub.avatarUrl || "",
          now,
          now,
          sub,
        ]
      );
      const user = await getUserBySub(sub);
      return { user, isNewUser: false };
    }

    // 2. Check if an account already exists with this verified email (prevent duplicate email crash)
    const [emailRows] = await db.query(
      "SELECT sub, email, name, avatar_url FROM users WHERE email = ? LIMIT 1",
      [normEmail]
    );
    if (emailRows.length > 0) {
      const existingRow = emailRows[0];
      // Update existing account's login timestamp and metadata without creating a duplicate
      await db.query(
        `UPDATE users
         SET name = ?, avatar_url = ?, updated_at = ?, last_login_at = ?
         WHERE sub = ?`,
        [
          name || existingRow.name || "",
          avatarUrl || existingRow.avatar_url || "",
          now,
          now,
          existingRow.sub,
        ]
      );
      const user = await getUserBySub(existingRow.sub);
      return { user, isNewUser: false };
    }

    // 3. First-time sign-in: atomic insert keyed on Google `sub`
    await db.query(
      `INSERT INTO users (sub, email, name, avatar_url, onboarding_completed, created_at, updated_at, last_login_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         email = VALUES(email),
         name = IF(VALUES(name) <> '', VALUES(name), name),
         avatar_url = IF(VALUES(avatar_url) <> '', VALUES(avatar_url), avatar_url),
         updated_at = VALUES(updated_at),
         last_login_at = VALUES(last_login_at)`,
      [sub, normEmail, name || "", avatarUrl || "", now, now, now]
    );
    const user = await getUserBySub(sub);
    return { user, isNewUser: true };
  }

  const store = readLocalStore();
  const existing =
    store.users[sub] ||
    Object.values(store.users).find((u) => u.email === normEmail);
  const isNewUser = !existing;
  const userId = existing?.sub || sub;
  const user = {
    sub: userId,
    email: normEmail,
    name: name || existing?.name || "",
    avatarUrl: avatarUrl || existing?.avatarUrl || "",
    onboardingCompleted: existing ? Boolean(existing.onboardingCompleted) : false,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    lastLoginAt: now,
  };
  store.users[userId] = user;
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
  return clearAllCompanies(sub);
}

// ==============================================================================
// Companies (Temporary imported records — 24h UTC expiration)
// ==============================================================================

const EMAIL_VALID_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;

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
  if (s.endsWith("Z")) return s;
  return `${s.replace(" ", "T")}Z`;
}

function mapCompanyRow(r) {
  const additionalData = parseJsonSafe(r.additional_data, {});
  const generatedMeta = parseJsonSafe(r.generated_meta, null);
  const generated =
    r.generated_subject || r.generated_email || generatedMeta
      ? {
          ...(generatedMeta && typeof generatedMeta === "object" ? generatedMeta : {}),
          subject: r.generated_subject ?? generatedMeta?.subject ?? "",
          body: r.generated_email ?? generatedMeta?.body ?? "",
        }
      : null;

  return {
    id: Number(r.id),
    userId: r.user_id,
    name: r.company_name || "",
    company_name: r.company_name || "",
    email: r.email || "",
    website: r.website || null,
    contact_name: r.contact_name || "",
    address: r.address || "",
    raw: additionalData && typeof additionalData === "object" ? additionalData : {},
    additional_data:
      additionalData && typeof additionalData === "object" ? additionalData : {},
    generated,
    generated_subject: r.generated_subject || "",
    generated_email: r.generated_email || "",
    status: r.status || "imported",
    created_at: toIsoUtc(r.created_at),
    updated_at: toIsoUtc(r.updated_at),
    expires_at: toIsoUtc(r.expires_at),
  };
}

export async function importCompaniesBatch(userId, rawRows = []) {
  if (!userId) throw new Error("Authenticated user ID is required.");
  const rows = Array.isArray(rawRows) ? rawRows : [];
  const totalRows = rows.length;

  let imported = 0;
  let skipped = 0;
  let duplicates = 0;
  let invalid = 0;
  const seenEmailsInBatch = new Set();
  const validToInsert = [];

  const db = await getPool();
  const existingEmailSet = new Set();
  if (db) {
    const [existing] = await db.query(
      `SELECT LOWER(email) AS email
       FROM companies
       WHERE user_id = ? AND expires_at > UTC_TIMESTAMP() AND email <> ''`,
      [userId]
    );
    for (const row of existing) {
      if (row.email) existingEmailSet.add(String(row.email).toLowerCase());
    }
  } else {
    const store = readLocalStore();
    const nowMs = Date.now();
    for (const c of store.companies || []) {
      if (
        c.user_id === userId &&
        new Date(c.expires_at).getTime() > nowMs &&
        c.email
      ) {
        existingEmailSet.add(String(c.email).toLowerCase());
      }
    }
  }

  for (const row of rows) {
    if (!row || typeof row !== "object") {
      skipped += 1;
      continue;
    }

    const companyName = String(row.name || row.company_name || "").trim().slice(0, 255);
    const email = String(row.email || "").trim().toLowerCase().slice(0, 255);
    const website = row.website ? String(row.website).trim().slice(0, 512) : null;
    const contactName = String(row.contact_name || row.contactName || "").trim().slice(0, 255) || null;
    const address = String(row.address || "").trim().slice(0, 512) || null;
    const additional = row.raw || row.additional_data || {};

    const hasAnyValue =
      companyName ||
      email ||
      website ||
      contactName ||
      address ||
      Object.values(additional).some((v) => String(v || "").trim() !== "");

    if (!hasAnyValue) {
      skipped += 1;
      continue;
    }

    if (!email || !EMAIL_VALID_RE.test(email)) {
      invalid += 1;
      continue;
    }

    if (seenEmailsInBatch.has(email) || existingEmailSet.has(email)) {
      duplicates += 1;
      continue;
    }

    seenEmailsInBatch.add(email);
    validToInsert.push({
      company_name: companyName || email.split("@")[0],
      email,
      website,
      contact_name: contactName,
      address,
      additional_data: additional,
    });
  }

  if (db) {
    if (validToInsert.length > 0) {
      const conn = await db.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query("SET time_zone = '+00:00'");

        const CHUNK = 100;
        for (let i = 0; i < validToInsert.length; i += CHUNK) {
          const chunk = validToInsert.slice(i, i + CHUNK);
          const placeholders = chunk
            .map(() => "(?, ?, ?, ?, ?, ?, ?, 'imported', UTC_TIMESTAMP(), UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR))")
            .join(", ");
          const params = [];
          for (const rec of chunk) {
            params.push(
              userId,
              rec.company_name,
              rec.email,
              rec.website,
              rec.contact_name,
              rec.address,
              JSON.stringify(rec.additional_data || {})
            );
          }
          await conn.query(
            `INSERT INTO companies
             (user_id, company_name, email, website, contact_name, address, additional_data, status, created_at, updated_at, expires_at)
             VALUES ${placeholders}`,
            params
          );
          imported += chunk.length;
        }
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    }
  } else {
    const store = readLocalStore();
    store.companies = Array.isArray(store.companies) ? store.companies : [];
    const nowIso = new Date().toISOString();
    const expIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    let nextId =
      store.companies.reduce((m, c) => Math.max(m, Number(c.id || 0)), 0) + 1;
    for (const rec of validToInsert) {
      store.companies.push({
        id: nextId++,
        user_id: userId,
        ...rec,
        generated_subject: null,
        generated_email: null,
        generated_meta: null,
        status: "imported",
        created_at: nowIso,
        updated_at: nowIso,
        expires_at: expIso,
      });
      imported += 1;
    }
    writeLocalStore(store);
  }

  const companies = await listCompanies(userId);
  return {
    totalRows,
    imported,
    skipped,
    duplicates,
    invalid,
    companies,
  };
}

export async function listCompanies(userId, { search = "", filter = "all" } = {}) {
  if (!userId) return [];
  const db = await getPool();
  if (db) {
    const params = [userId];
    let sql = `
      SELECT id, user_id, company_name, email, website, contact_name, address,
             additional_data, generated_subject, generated_email, generated_meta,
             status, created_at, updated_at, expires_at
      FROM companies
      WHERE user_id = ? AND expires_at > UTC_TIMESTAMP()
    `;
    const q = String(search || "").trim();
    if (q) {
      const like = `%${q}%`;
      sql += ` AND (company_name LIKE ? OR email LIKE ? OR COALESCE(address, '') LIKE ? OR COALESCE(contact_name, '') LIKE ?)`;
      params.push(like, like, like, like);
    }
    if (filter === "email") {
      sql += ` AND email <> ''`;
    } else if (filter === "drafted") {
      sql += ` AND (status = 'drafted' OR generated_email IS NOT NULL)`;
    } else if (filter === "sent") {
      sql += ` AND status = 'sent'`;
    } else if (filter === "pending") {
      sql += ` AND status = 'imported' AND generated_email IS NULL`;
    }
    sql += ` ORDER BY id DESC`;

    const [rows] = await db.query(sql, params);
    return rows.map(mapCompanyRow);
  }

  const store = readLocalStore();
  const nowMs = Date.now();
  const q = String(search || "").trim().toLowerCase();
  return (store.companies || [])
    .filter((c) => {
      if (c.user_id !== userId) return false;
      if (new Date(c.expires_at).getTime() <= nowMs) return false;
      if (filter === "email" && !c.email) return false;
      if (filter === "drafted" && c.status !== "drafted" && !c.generated_email) return false;
      if (filter === "sent" && c.status !== "sent") return false;
      if (filter === "pending" && (c.status !== "imported" || c.generated_email)) return false;
      if (q) {
        const hay = `${c.company_name || ""} ${c.email || ""} ${c.address || ""} ${c.contact_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => Number(b.id) - Number(a.id))
    .map(mapCompanyRow);
}

export async function getCompanyById(userId, id) {
  const numId = Number(id);
  if (!userId || !Number.isFinite(numId) || numId <= 0) return null;
  const db = await getPool();
  if (db) {
    const [rows] = await db.query(
      `SELECT id, user_id, company_name, email, website, contact_name, address,
              additional_data, generated_subject, generated_email, generated_meta,
              status, created_at, updated_at, expires_at
       FROM companies
       WHERE id = ? AND user_id = ? AND expires_at > UTC_TIMESTAMP()
       LIMIT 1`,
      [numId, userId]
    );
    return rows.length ? mapCompanyRow(rows[0]) : null;
  }

  const store = readLocalStore();
  const nowMs = Date.now();
  const found = (store.companies || []).find(
    (c) =>
      Number(c.id) === numId &&
      c.user_id === userId &&
      new Date(c.expires_at).getTime() > nowMs
  );
  return found ? mapCompanyRow(found) : null;
}

export async function updateCompanyEmail(
  userId,
  id,
  { subject, body, meta, status } = {}
) {
  const numId = Number(id);
  if (!userId || !Number.isFinite(numId) || numId <= 0) return null;
  const db = await getPool();
  if (db) {
    // Strictly preserve expires_at (never extend 24h expiration on edit/regenerate)
    const [res] = await db.query(
      `UPDATE companies
       SET generated_subject = ?,
           generated_email = ?,
           generated_meta = ?,
           status = COALESCE(?, status),
           updated_at = UTC_TIMESTAMP()
       WHERE id = ? AND user_id = ? AND expires_at > UTC_TIMESTAMP()`,
      [
        String(subject ?? "").slice(0, 500),
        body !== undefined && body !== null ? String(body) : null,
        meta ? JSON.stringify(meta) : null,
        status || null,
        numId,
        userId,
      ]
    );
    if (!res.affectedRows) return null;
    return getCompanyById(userId, numId);
  }

  const store = readLocalStore();
  const nowMs = Date.now();
  const idx = (store.companies || []).findIndex(
    (c) =>
      Number(c.id) === numId &&
      c.user_id === userId &&
      new Date(c.expires_at).getTime() > nowMs
  );
  if (idx === -1) return null;
  store.companies[idx] = {
    ...store.companies[idx],
    generated_subject: String(subject ?? "").slice(0, 500),
    generated_email: body !== undefined && body !== null ? String(body) : null,
    generated_meta: meta || null,
    status: status || store.companies[idx].status,
    updated_at: new Date().toISOString(),
  };
  writeLocalStore(store);
  return mapCompanyRow(store.companies[idx]);
}

export async function markCompanySent(userId, id) {
  const numId = Number(id);
  if (!userId || !Number.isFinite(numId) || numId <= 0) return null;
  const db = await getPool();
  if (db) {
    await db.query(
      `UPDATE companies
       SET status = 'sent', updated_at = UTC_TIMESTAMP()
       WHERE id = ? AND user_id = ? AND expires_at > UTC_TIMESTAMP()`,
      [numId, userId]
    );
    return getCompanyById(userId, numId);
  }
  const store = readLocalStore();
  const idx = (store.companies || []).findIndex(
    (c) => Number(c.id) === numId && c.user_id === userId
  );
  if (idx === -1) return null;
  store.companies[idx].status = "sent";
  store.companies[idx].updated_at = new Date().toISOString();
  writeLocalStore(store);
  return mapCompanyRow(store.companies[idx]);
}

export async function deleteCompanyById(userId, id) {
  const numId = Number(id);
  if (!userId || !Number.isFinite(numId) || numId <= 0) return 0;
  const db = await getPool();
  if (db) {
    const [res] = await db.query(
      "DELETE FROM companies WHERE id = ? AND user_id = ?",
      [numId, userId]
    );
    return Number(res.affectedRows || 0);
  }
  const store = readLocalStore();
  const before = (store.companies || []).length;
  store.companies = (store.companies || []).filter(
    (c) => !(Number(c.id) === numId && c.user_id === userId)
  );
  writeLocalStore(store);
  return before - store.companies.length;
}

export async function deleteCompaniesByIds(userId, ids = []) {
  const cleanIds = Array.from(
    new Set(
      (Array.isArray(ids) ? ids : [])
        .map((x) => Number(x))
        .filter((n) => Number.isFinite(n) && n > 0)
    )
  );
  if (!userId || cleanIds.length === 0) return 0;

  const db = await getPool();
  if (db) {
    const placeholders = cleanIds.map(() => "?").join(",");
    const [res] = await db.query(
      `DELETE FROM companies WHERE user_id = ? AND id IN (${placeholders})`,
      [userId, ...cleanIds]
    );
    return Number(res.affectedRows || 0);
  }
  const idSet = new Set(cleanIds);
  const store = readLocalStore();
  const before = (store.companies || []).length;
  store.companies = (store.companies || []).filter(
    (c) => !(c.user_id === userId && idSet.has(Number(c.id)))
  );
  writeLocalStore(store);
  return before - store.companies.length;
}

export async function clearAllCompanies(userId) {
  if (!userId) return { ok: true, deleted: 0 };
  const db = await getPool();
  if (db) {
    const [res] = await db.query("DELETE FROM companies WHERE user_id = ?", [
      userId,
    ]);
    return { ok: true, deleted: Number(res.affectedRows || 0) };
  }
  const store = readLocalStore();
  const before = (store.companies || []).length;
  store.companies = (store.companies || []).filter((c) => c.user_id !== userId);
  writeLocalStore(store);
  return { ok: true, deleted: before - store.companies.length };
}
