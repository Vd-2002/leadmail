import crypto from "crypto";
import { OAuth2Client } from "google-auth-library";
import {
  constantTimeEquals,
  decryptToken,
  encryptToken,
  sha256Hex,
} from "./crypto.js";
import {
  consumeOAuthState,
  getGmailConnection,
  saveGmailConnection,
  saveOAuthState,
  upsertUser,
} from "./db.js";
import { createUserSession } from "./session.js";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
export const GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export const LOGIN_SCOPES = ["openid", "email", "profile"];
export const OAUTH_SCOPES = [
  "openid",
  "email",
  "profile",
  GMAIL_SEND_SCOPE,
  GMAIL_READONLY_SCOPE,
];
const OAUTH_STATE_TTL_SECONDS = 600;

export function getGoogleOAuthConfig() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const redirectUri = (process.env.GOOGLE_REDIRECT_URI || "").trim();

  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error(
      "Google OAuth is not configured (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI)."
    );
  }
  return { clientId, clientSecret, redirectUri };
}

export async function startGoogleOAuth({
  forceConsent = false,
  returnTab = "workspace",
  intent = "login",
} = {}) {
  const { clientId, redirectUri } = getGoogleOAuthConfig();
  const state = crypto.randomBytes(32).toString("base64url");
  const codeVerifier = crypto.randomBytes(48).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier, "utf8")
    .digest("base64url");
  const csrfBinding = crypto.randomBytes(24).toString("base64url");
  const stateHash = sha256Hex(state);

  const normalizedIntent = intent === "gmail" ? "gmail" : "login";

  await saveOAuthState(
    stateHash,
    {
      codeVerifier,
      csrfBinding,
      returnTab,
      intent: normalizedIntent,
      createdAt: Date.now(),
    },
    OAUTH_STATE_TTL_SECONDS
  );

  // Keep Google login logically separate from Gmail send authorization
  const scopes = normalizedIntent === "gmail" ? OAUTH_SCOPES : LOGIN_SCOPES;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes.join(" "),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  if (normalizedIntent === "gmail") {
    params.set("access_type", "offline");
    params.set("include_granted_scopes", "true");
    params.set("prompt", "consent select_account");
  } else if (forceConsent) {
    params.set("prompt", "consent select_account");
  } else {
    params.set("prompt", "select_account");
  }

  return {
    authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    oauthCookieValue: `${stateHash}.${csrfBinding}`,
  };
}

export async function completeGoogleOAuth({ code, state, oauthCookieValue }) {
  if (!code || !state || !oauthCookieValue || !oauthCookieValue.includes(".")) {
    throw Object.assign(new Error("Invalid OAuth callback state."), {
      code: "invalid_state",
    });
  }

  const [cookieStateHash, cookieBinding] = oauthCookieValue.split(".", 2);
  const actualStateHash = sha256Hex(state);
  if (!constantTimeEquals(cookieStateHash, actualStateHash)) {
    throw Object.assign(new Error("OAuth state mismatch (CSRF check failed)."), {
      code: "invalid_state",
    });
  }

  const storedState = await consumeOAuthState(actualStateHash);

  if (
    !storedState ||
    !constantTimeEquals(String(storedState.csrfBinding || ""), cookieBinding)
  ) {
    throw Object.assign(new Error("OAuth state expired or already used."), {
      code: "invalid_state",
    });
  }

  const intent = storedState.intent === "gmail" ? "gmail" : "login";
  const { clientId, clientSecret, redirectUri } = getGoogleOAuthConfig();

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: storedState.codeVerifier,
    }),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw Object.assign(new Error("Google authorization code exchange failed."), {
      code: "token_exchange_failed",
    });
  }

  const grantedScopes = new Set(
    String(tokenData.scope || "")
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
  );

  if (!tokenData.id_token) {
    throw Object.assign(new Error("Google did not return an ID token."), {
      code: "invalid_id_token",
    });
  }

  const oauthClient = new OAuth2Client(clientId);
  let payload;
  try {
    const ticket = await oauthClient.verifyIdToken({
      idToken: tokenData.id_token,
      audience: clientId,
    });
    payload = ticket.getPayload();
  } catch {
    throw Object.assign(new Error("Google ID token verification failed."), {
      code: "invalid_id_token",
    });
  }

  const sub = String(payload?.sub || "").trim();
  const email = String(payload?.email || "").trim().toLowerCase();
  const name = String(payload?.name || "").trim();
  const avatarUrl = String(payload?.picture || "").trim();
  const emailVerified = Boolean(payload?.email_verified);

  if (!sub || !email || !emailVerified) {
    throw Object.assign(
      new Error("Verified Google account identity could not be confirmed."),
      { code: "unverified_email" }
    );
  }

  const { user, isNewUser } = await upsertUser({ sub, email, name, avatarUrl });
  const effectiveSub = user?.sub || sub;
  const existingConn = await getGmailConnection(effectiveSub);
  const now = Date.now();
  let gmailWarning = "";
  let gmailConnected = false;

  // Only update Gmail OAuth tokens during Gmail authorization intent (or if Google explicitly returned them)
  if (intent === "gmail") {
    if (grantedScopes.has(GMAIL_SEND_SCOPE)) {
      let encryptedRefreshToken = "";
      if (tokenData.refresh_token) {
        encryptedRefreshToken = encryptToken(tokenData.refresh_token, effectiveSub);
      } else if (existingConn?.encryptedRefreshToken) {
        encryptedRefreshToken = existingConn.encryptedRefreshToken;
      }

      if (encryptedRefreshToken) {
        const expiresInSec = Math.max(60, Number(tokenData.expires_in || 3600));
        const accessTokenExpiresAt = now + expiresInSec * 1000;
        const encryptedAccessToken = encryptToken(tokenData.access_token, effectiveSub);
        await saveGmailConnection(effectiveSub, {
          sub: effectiveSub,
          email,
          encryptedRefreshToken,
          encryptedAccessToken,
          accessTokenExpiresAt,
          scopes: Array.from(grantedScopes),
          status: "connected",
          lastError: "",
          connectedAt: existingConn?.connectedAt || now,
          updatedAt: now,
        });
        gmailConnected = true;
      } else {
        gmailWarning = "no_refresh_token";
      }
    } else {
      gmailWarning = "insufficient_scope";
    }
  }

  const session = await createUserSession({
    sub: effectiveSub,
    email: user?.email || email,
    name: name || user?.name || "",
  });

  return {
    sub: effectiveSub,
    email: user?.email || email,
    name: name || user?.name || "",
    isNewUser,
    intent,
    gmailConnected,
    onboardingCompleted: Boolean(user?.onboardingCompleted),
    gmailWarning,
    cookieValue: session.cookieValue,
    returnTab:
      storedState.returnTab || (intent === "gmail" ? "settings" : "workspace"),
  };
}

export async function getGmailConnectionSummary(sub) {
  if (!sub) {
    return {
      connected: false,
      status: "disconnected",
      email: "",
      needsReconnect: false,
      lastError: "",
      updatedAt: null,
    };
  }

  const conn = await getGmailConnection(sub);
  if (!conn) {
    return {
      connected: false,
      status: "disconnected",
      email: "",
      needsReconnect: false,
      lastError: "",
      updatedAt: null,
    };
  }

  const status = conn.status || "disconnected";
  const scopes = Array.isArray(conn.scopes) ? conn.scopes : [];
  const hasSendScope = scopes.includes(GMAIL_SEND_SCOPE);
  const hasReadScope = scopes.includes(GMAIL_READONLY_SCOPE);
  return {
    connected: status === "connected" && Boolean(conn.encryptedRefreshToken),
    status,
    email: conn.email || "",
    hasSendScope,
    hasReadScope,
    needsScopeUpgrade: status === "connected" && Boolean(conn.encryptedRefreshToken) && !hasReadScope,
    needsReconnect: status === "revoked" || status === "expired",
    lastError: conn.lastError || "",
    updatedAt: conn.updatedAt || null,
  };
}

export async function markConnectionStatus(sub, status, lastError = "") {
  const existing = await getGmailConnection(sub);
  if (!existing) return;
  await saveGmailConnection(sub, {
    ...existing,
    status,
    lastError: String(lastError || "").slice(0, 300),
    encryptedAccessToken: "",
    accessTokenExpiresAt: 0,
    updatedAt: Date.now(),
  });
}

export async function getValidAccessToken(sub, { forceRefresh = false } = {}) {
  const conn = await getGmailConnection(sub);

  if (!conn || conn.status === "disconnected" || !conn.encryptedRefreshToken) {
    throw Object.assign(
      new Error("Connect your Gmail account before sending emails."),
      { status: 400, code: "gmail_not_connected" }
    );
  }
  if (conn.status === "revoked" || conn.status === "expired") {
    throw Object.assign(
      new Error(
        "Your Gmail authorization expired or was revoked. Reconnect Gmail in Settings."
      ),
      { status: 401, code: "gmail_revoked" }
    );
  }

  if (
    !forceRefresh &&
    conn.encryptedAccessToken &&
    Number(conn.accessTokenExpiresAt || 0) > Date.now() + 60_000
  ) {
    try {
      const accessToken = decryptToken(conn.encryptedAccessToken, sub);
      return { accessToken, email: conn.email };
    } catch {
      // Fall through to refresh using refresh token
    }
  }

  let refreshToken;
  try {
    refreshToken = decryptToken(conn.encryptedRefreshToken, sub);
  } catch {
    await markConnectionStatus(
      sub,
      "revoked",
      "Stored refresh token could not be decrypted. Please reconnect Gmail."
    );
    throw Object.assign(
      new Error(
        "Stored Gmail authorization is invalid. Please reconnect Gmail in Settings."
      ),
      { status: 401, code: "gmail_revoked" }
    );
  }

  const { clientId, clientSecret } = getGoogleOAuthConfig();
  let tokenRes;
  let tokenData = {};
  try {
    tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    tokenData = await tokenRes.json().catch(() => ({}));
  } catch {
    throw Object.assign(
      new Error("Could not reach Google OAuth service. Please try again."),
      { status: 502, code: "google_unavailable" }
    );
  }

  if (!tokenRes.ok || !tokenData.access_token) {
    const errCode = String(tokenData.error || "").toLowerCase();
    if (errCode === "invalid_grant" || tokenRes.status === 400 || tokenRes.status === 401) {
      await markConnectionStatus(
        sub,
        "revoked",
        "Gmail authorization expired or was revoked. Reconnect required."
      );
      throw Object.assign(
        new Error(
          "Your Gmail authorization expired or was revoked. Please reconnect Gmail in Settings."
        ),
        { status: 401, code: "gmail_revoked" }
      );
    }
    throw Object.assign(
      new Error("Failed to refresh Google access token. Please try again."),
      { status: 502, code: "token_refresh_failed" }
    );
  }

  const expiresInSec = Math.max(60, Number(tokenData.expires_in || 3600));
  const nextRefreshEncrypted = tokenData.refresh_token
    ? encryptToken(tokenData.refresh_token, sub)
    : conn.encryptedRefreshToken;

  await saveGmailConnection(sub, {
    ...conn,
    encryptedRefreshToken: nextRefreshEncrypted,
    encryptedAccessToken: encryptToken(tokenData.access_token, sub),
    accessTokenExpiresAt: Date.now() + expiresInSec * 1000,
    status: "connected",
    lastError: "",
    updatedAt: Date.now(),
  });

  return { accessToken: tokenData.access_token, email: conn.email };
}

export async function disconnectGmail(sub) {
  const conn = await getGmailConnection(sub);

  if (conn?.encryptedRefreshToken) {
    try {
      const refreshToken = decryptToken(conn.encryptedRefreshToken, sub);
      await fetch(
        `https://oauth2.googleapis.com/revoke?${new URLSearchParams({ token: refreshToken }).toString()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
        }
      );
    } catch {
      // Best-effort revocation; local credential removal proceeds regardless.
    }
  }

  await saveGmailConnection(sub, {
    sub,
    email: conn?.email || "",
    encryptedRefreshToken: "",
    encryptedAccessToken: "",
    accessTokenExpiresAt: 0,
    scopes: [],
    status: "disconnected",
    lastError: "",
    connectedAt: conn?.connectedAt || Date.now(),
    updatedAt: Date.now(),
  });

  return {
    ok: true,
    connected: false,
    status: "disconnected",
    email: "",
  };
}
