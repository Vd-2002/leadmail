import logging
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import id_token as google_id_token
from google_auth_oauthlib.flow import Flow

from db import get_conn
from security import hash_state

logger = logging.getLogger("leadmail.google_login")

os.environ.setdefault("OAUTHLIB_RELAX_TOKEN_SCOPE", "1")

LOGIN_SCOPES = [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
]
STATE_TTL_MINUTES = 10
EXCHANGE_TTL_SECONDS = 90


def get_google_login_config() -> tuple[str, str, str]:
    client_id = (os.getenv("GOOGLE_CLIENT_ID") or "").strip()
    client_secret = (os.getenv("GOOGLE_CLIENT_SECRET") or "").strip()
    login_redirect = (os.getenv("GOOGLE_LOGIN_REDIRECT_URI") or "").strip()

    if not login_redirect:
        gmail_redirect = (os.getenv("GOOGLE_REDIRECT_URI") or "").strip()
        if gmail_redirect.endswith("/api/auth/google/callback"):
            login_redirect = gmail_redirect[: -len("/api/auth/google/callback")] + "/api/auth/google/login/callback"
        elif gmail_redirect:
            base = gmail_redirect.split("/api/")[0].rstrip("/")
            login_redirect = f"{base}/api/auth/google/login/callback"

    if not (client_id and client_secret and login_redirect):
        raise HTTPException(
            500,
            "Google Sign-In is not configured on the server (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_LOGIN_REDIRECT_URI).",
        )
    return client_id, client_secret, login_redirect


def _login_flow(code_verifier: str | None = None) -> Flow:
    client_id, client_secret, redirect_uri = get_google_login_config()
    kwargs = {"redirect_uri": redirect_uri}
    if code_verifier:
        kwargs["code_verifier"] = code_verifier
        kwargs["autogenerate_code_verifier"] = False
    client_config = {
        "web": {
            "client_id": client_id,
            "client_secret": client_secret,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [redirect_uri],
        }
    }
    return Flow.from_client_config(client_config, scopes=LOGIN_SCOPES, **kwargs)


def build_google_login_url() -> str:
    state = secrets.token_urlsafe(32)
    flow = _login_flow()
    auth_url, _ = flow.authorization_url(
        access_type="online",
        prompt="select_account",
        include_granted_scopes="false",
        state=state,
    )
    code_verifier = flow.code_verifier or ""
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=STATE_TTL_MINUTES)

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM oauth_states WHERE expires_at < NOW()")
            cur.execute(
                """
                INSERT INTO oauth_states (state_hash, user_id, code_verifier, purpose, expires_at)
                VALUES (%s, NULL, %s, 'google_login', %s)
                """,
                (hash_state(state), code_verifier, expires_at),
            )
    return auth_url


def consume_login_state(state: str) -> dict | None:
    if not state:
        return None
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                DELETE FROM oauth_states
                WHERE state_hash = %s AND purpose = 'google_login'
                RETURNING code_verifier, expires_at
                """,
                (hash_state(state),),
            )
            row = cur.fetchone()
    if not row:
        return None
    expires_at = row["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        return None
    return row


def complete_google_login(code: str, state_row: dict) -> dict:
    client_id, _, _ = get_google_login_config()
    flow = _login_flow(code_verifier=state_row["code_verifier"])
    try:
        token_payload = flow.fetch_token(code=code)
    except Exception as exc:
        logger.warning("Google Sign-In token exchange failed: %s", type(exc).__name__)
        raise ValueError("token_exchange_failed") from exc

    raw_id_token = token_payload.get("id_token") or getattr(flow.credentials, "id_token", None)
    if not raw_id_token:
        raise ValueError("missing_id_token")

    try:
        claims = google_id_token.verify_oauth2_token(
            raw_id_token,
            GoogleAuthRequest(),
            client_id,
        )
    except Exception as exc:
        logger.warning("Google ID token verification failed: %s", type(exc).__name__)
        raise ValueError("invalid_id_token") from exc

    if claims.get("iss") not in ("https://accounts.google.com", "accounts.google.com"):
        raise ValueError("invalid_id_token")

    google_sub = (claims.get("sub") or "").strip()
    email = (claims.get("email") or "").strip().lower()
    email_verified = bool(claims.get("email_verified"))
    name = (claims.get("name") or "").strip()

    if not google_sub or not email:
        raise ValueError("identity_unavailable")
    if not email_verified:
        raise ValueError("unverified_email")

    with get_conn() as conn:
        with conn.cursor() as cur:
            # 1. Look up existing Google-linked account by stable Google `sub`.
            cur.execute(
                "SELECT id, email, name, google_sub, auth_provider FROM users WHERE google_sub = %s",
                (google_sub,),
            )
            user = cur.fetchone()
            if user:
                if name and not user["name"]:
                    cur.execute(
                        "UPDATE users SET name = %s, updated_at = NOW() WHERE id = %s",
                        (name, user["id"]),
                    )
                    user["name"] = name
                return {"id": user["id"], "email": user["email"], "name": user["name"]}

            # 2. Do NOT auto-link an existing password account by email alone.
            cur.execute("SELECT id, auth_provider FROM users WHERE email = %s", (email,))
            existing_email_user = cur.fetchone()
            if existing_email_user:
                raise ValueError("account_exists_password")

            # 3. Create new LeadMail account linked to Google `sub`.
            user_id = str(uuid.uuid4())
            cur.execute(
                """
                INSERT INTO users (id, email, name, password_hash, google_sub, auth_provider)
                VALUES (%s, %s, %s, '', %s, 'google')
                RETURNING id, email, name
                """,
                (user_id, email, name, google_sub),
            )
            user = cur.fetchone()
            if name:
                cur.execute(
                    """
                    INSERT INTO user_settings (user_id, sender_name)
                    VALUES (%s, %s)
                    ON CONFLICT (user_id) DO NOTHING
                    """,
                    (user_id, name),
                )
            return user


def create_login_exchange_code(user_id: str) -> str:
    code = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=EXCHANGE_TTL_SECONDS)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO oauth_states (state_hash, user_id, code_verifier, purpose, expires_at)
                VALUES (%s, %s, '', 'session_exchange', %s)
                """,
                (hash_state(code), user_id, expires_at),
            )
    return code


def consume_login_exchange_code(code: str) -> dict | None:
    if not code:
        return None
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                DELETE FROM oauth_states
                WHERE state_hash = %s AND purpose = 'session_exchange'
                RETURNING user_id, expires_at
                """,
                (hash_state(code),),
            )
            row = cur.fetchone()
            if not row:
                return None
            expires_at = row["expires_at"]
            if expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=timezone.utc)
            if expires_at < datetime.now(timezone.utc):
                return None
            cur.execute(
                "SELECT id, email, name FROM users WHERE id = %s",
                (row["user_id"],),
            )
            return cur.fetchone()
