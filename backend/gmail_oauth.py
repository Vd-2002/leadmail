import base64
import hashlib
import logging
import os
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr

import httpx
from fastapi import HTTPException
from google.auth.exceptions import RefreshError
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import id_token as google_id_token
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from db import get_conn
from security import decrypt_token, encrypt_token, hash_state

logger = logging.getLogger("leadmail.gmail")

os.environ.setdefault("OAUTHLIB_RELAX_TOKEN_SCOPE", "1")

GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send"
OAUTH_SCOPES = [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    GMAIL_SEND_SCOPE,
]

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")
STATE_TTL_MINUTES = 10
DEDUPE_WINDOW_SECONDS = 15


def get_google_oauth_settings() -> tuple[str, str, str]:
    client_id = (os.getenv("GOOGLE_CLIENT_ID") or "").strip()
    client_secret = (os.getenv("GOOGLE_CLIENT_SECRET") or "").strip()
    redirect_uri = (os.getenv("GOOGLE_REDIRECT_URI") or "").strip()
    if not (client_id and client_secret and redirect_uri):
        raise HTTPException(
            500,
            "Google OAuth is not configured on the server (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI).",
        )
    return client_id, client_secret, redirect_uri


def _client_config(client_id: str, client_secret: str, redirect_uri: str) -> dict:
    return {
        "web": {
            "client_id": client_id,
            "client_secret": client_secret,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [redirect_uri],
        }
    }


def _new_flow(code_verifier: str | None = None) -> Flow:
    client_id, client_secret, redirect_uri = get_google_oauth_settings()
    kwargs = {"redirect_uri": redirect_uri}
    if code_verifier:
        kwargs["code_verifier"] = code_verifier
        kwargs["autogenerate_code_verifier"] = False
    return Flow.from_client_config(
        _client_config(client_id, client_secret, redirect_uri),
        scopes=OAUTH_SCOPES,
        **kwargs,
    )


def build_google_auth_url(user_id: str) -> str:
    state = secrets.token_urlsafe(32)
    flow = _new_flow()
    auth_url, _ = flow.authorization_url(
        access_type="offline",
        prompt="consent",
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
                VALUES (%s, %s, %s, 'gmail_connect', %s)
                """,
                (hash_state(state), user_id, code_verifier, expires_at),
            )
    return auth_url


def consume_oauth_state(state: str) -> dict | None:
    if not state:
        return None
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                DELETE FROM oauth_states
                WHERE state_hash = %s AND purpose = 'gmail_connect'
                RETURNING user_id, code_verifier, expires_at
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


def _fetch_google_identity(creds: Credentials, client_id: str, token_payload: dict) -> tuple[str, str]:
    raw_id_token = token_payload.get("id_token") or getattr(creds, "id_token", None)
    if raw_id_token:
        try:
            claims = google_id_token.verify_oauth2_token(
                raw_id_token,
                GoogleAuthRequest(),
                client_id,
            )
            email = (claims.get("email") or "").strip().lower()
            sub = (claims.get("sub") or "").strip()
            if email:
                return email, sub
        except Exception as exc:
            logger.warning("Failed to verify Google id_token locally: %s", type(exc).__name__)

    # Fallback: OpenID Connect userinfo endpoint over HTTPS
    try:
        r = httpx.get(
            "https://openidconnect.googleapis.com/v1/userinfo",
            headers={"Authorization": f"Bearer {creds.token}"},
            timeout=10,
        )
        if r.status_code == 200:
            info = r.json()
            email = (info.get("email") or "").strip().lower()
            sub = (info.get("sub") or "").strip()
            if email:
                return email, sub
    except Exception as exc:
        logger.warning("Failed to fetch Google userinfo: %s", type(exc).__name__)

    raise ValueError("identity_unavailable")


def complete_google_callback(code: str, state_row: dict) -> str:
    user_id = state_row["user_id"]
    code_verifier = state_row["code_verifier"]
    client_id, _, _ = get_google_oauth_settings()

    flow = _new_flow(code_verifier=code_verifier)
    try:
        token_payload = flow.fetch_token(code=code)
    except Exception as exc:
        logger.warning("Google token exchange failed for user_id=%s: %s", user_id, type(exc).__name__)
        raise ValueError("token_exchange_failed") from exc

    creds = flow.credentials
    raw_scope_str = token_payload.get("scope") or " ".join(creds.scopes or [])
    granted_scopes = {s.strip() for s in str(raw_scope_str).split() if s.strip()}
    if GMAIL_SEND_SCOPE not in granted_scopes:
        raise ValueError("insufficient_scope")

    gmail_email, google_sub = _fetch_google_identity(creds, client_id, token_payload)
    refresh_token = creds.refresh_token or ""

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, gmail_email, encrypted_refresh_token
                FROM gmail_connections
                WHERE user_id = %s
                """,
                (user_id,),
            )
            existing = cur.fetchone()

            if refresh_token:
                enc_refresh = encrypt_token(refresh_token, user_id)
            elif existing and existing["gmail_email"].lower() == gmail_email and existing["encrypted_refresh_token"]:
                enc_refresh = existing["encrypted_refresh_token"]
            else:
                raise ValueError("no_refresh_token")

            scope_text = " ".join(sorted(granted_scopes))
            if existing:
                cur.execute(
                    """
                    UPDATE gmail_connections
                    SET gmail_email = %s,
                        google_account_id = %s,
                        encrypted_refresh_token = %s,
                        scopes = %s,
                        status = 'connected',
                        last_error = '',
                        updated_at = NOW()
                    WHERE user_id = %s
                    """,
                    (gmail_email, google_sub, enc_refresh, scope_text, user_id),
                )
            else:
                cur.execute(
                    """
                    INSERT INTO gmail_connections (
                        id, user_id, gmail_email, google_account_id,
                        encrypted_refresh_token, scopes, status, last_error
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, 'connected', '')
                    """,
                    (str(uuid.uuid4()), user_id, gmail_email, google_sub, enc_refresh, scope_text),
                )

    return gmail_email


def get_google_status(user_id: str) -> dict:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT gmail_email, status, last_error, updated_at
                FROM gmail_connections
                WHERE user_id = %s
                """,
                (user_id,),
            )
            row = cur.fetchone()

    if not row:
        return {
            "connected": False,
            "status": "disconnected",
            "email": "",
            "needs_reconnect": False,
            "last_error": "",
            "updated_at": None,
        }

    status = row["status"]
    return {
        "connected": status == "connected",
        "status": status,
        "email": row["gmail_email"],
        "needs_reconnect": status in ("revoked", "expired"),
        "last_error": row["last_error"] or "",
        "updated_at": row["updated_at"].isoformat() if row["updated_at"] else None,
    }


def _mark_connection_error(user_id: str, status: str, message: str):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE gmail_connections
                SET status = %s, last_error = %s, updated_at = NOW()
                WHERE user_id = %s
                """,
                (status, message[:300], user_id),
            )


def disconnect_google(user_id: str) -> dict:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                DELETE FROM gmail_connections
                WHERE user_id = %s
                RETURNING encrypted_refresh_token
                """,
                (user_id,),
            )
            row = cur.fetchone()

    if row and row.get("encrypted_refresh_token"):
        try:
            refresh_token = decrypt_token(row["encrypted_refresh_token"], user_id)
            httpx.post(
                "https://oauth2.googleapis.com/revoke",
                params={"token": refresh_token},
                headers={"content-type": "application/x-www-form-urlencoded"},
                timeout=8,
            )
        except Exception:
            # Local connection record is already deleted; revocation failure is non-fatal.
            pass

    return {
        "ok": True,
        "connected": False,
        "status": "disconnected",
        "email": "",
    }


def _load_refreshed_credentials(user_id: str) -> tuple[Credentials, str]:
    client_id, client_secret, _ = get_google_oauth_settings()
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT gmail_email, encrypted_refresh_token, scopes, status
                FROM gmail_connections
                WHERE user_id = %s
                """,
                (user_id,),
            )
            row = cur.fetchone()

    if not row or row["status"] == "disconnected":
        raise HTTPException(400, "No Gmail account is connected. Connect Gmail in Settings first.")
    if row["status"] in ("revoked", "expired"):
        raise HTTPException(
            401,
            "Your Gmail authorization expired or was revoked. Please reconnect Gmail in Settings.",
        )

    try:
        refresh_token = decrypt_token(row["encrypted_refresh_token"], user_id)
    except Exception as exc:
        logger.error("Failed to decrypt stored refresh token for user_id=%s", user_id)
        _mark_connection_error(user_id, "revoked", "Stored authorization could not be decrypted.")
        raise HTTPException(
            401,
            "Stored Gmail authorization is invalid. Please reconnect Gmail in Settings.",
        ) from exc

    scopes = [s for s in (row["scopes"] or GMAIL_SEND_SCOPE).split() if s]
    if GMAIL_SEND_SCOPE not in scopes:
        raise HTTPException(
            403,
            "Gmail send permission was not granted. Please reconnect Gmail and allow sending emails.",
        )

    creds = Credentials(
        token=None,
        refresh_token=refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=client_id,
        client_secret=client_secret,
        scopes=scopes,
    )

    try:
        creds.refresh(GoogleAuthRequest())
    except RefreshError as exc:
        logger.warning("Google refresh token rejected for user_id=%s: %s", user_id, exc)
        _mark_connection_error(
            user_id,
            "revoked",
            "Gmail authorization expired or was revoked. Reconnect required.",
        )
        raise HTTPException(
            401,
            "Your Gmail authorization expired or was revoked. Please reconnect Gmail in Settings.",
        ) from exc
    except Exception as exc:
        logger.error("Google token refresh failed for user_id=%s: %s", user_id, type(exc).__name__)
        raise HTTPException(502, "Could not reach Google OAuth service. Please try again.") from exc

    return creds, row["gmail_email"]


def test_gmail_connection(user_id: str) -> dict:
    creds, gmail_email = _load_refreshed_credentials(user_id)
    if not creds.token:
        raise HTTPException(502, "Google did not return a valid access token.")
    return {
        "ok": True,
        "email": gmail_email,
        "status": "connected",
    }


def _parse_recipients(to_value: str | list[str]) -> list[str]:
    if isinstance(to_value, list):
        raw_parts = [str(x).strip() for x in to_value]
    else:
        raw_parts = [p.strip() for p in re.split(r"[,;]+", str(to_value or ""))]
    recipients = [p for p in raw_parts if p]
    if not recipients:
        raise HTTPException(400, "Recipient email address is required.")
    invalid = [r for r in recipients if not EMAIL_RE.match(r)]
    if invalid:
        raise HTTPException(400, f"Invalid recipient email address: {invalid[0]}")
    return recipients


def _build_mime_message(
    sender_email: str,
    sender_name: str,
    recipients: list[str],
    subject: str,
    body: str,
    html_body: str | None = None,
) -> str:
    if html_body and html_body.strip():
        msg = MIMEMultipart("alternative")
        msg.attach(MIMEText(body or "", "plain", "utf-8"))
        msg.attach(MIMEText(html_body, "html", "utf-8"))
    else:
        msg = MIMEText(body or "", "plain", "utf-8")

    msg["From"] = formataddr((sender_name, sender_email)) if sender_name else sender_email
    msg["Reply-To"] = sender_email
    msg["To"] = ", ".join(recipients)
    msg["Subject"] = subject or ""
    return base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")


def _compute_dedupe_key(
    user_id: str,
    recipients: list[str],
    subject: str,
    body: str,
    html_body: str | None,
    client_key: str | None,
) -> tuple[str, bool]:
    if client_key and client_key.strip():
        return f"req:{client_key.strip()}", False
    digest = hashlib.sha256(
        f"{user_id}|{','.join(recipients)}|{subject}|{body}|{html_body or ''}".encode("utf-8")
    ).hexdigest()
    return f"hash:{digest}", True


def send_gmail_message(
    user_id: str,
    to: str | list[str],
    subject: str,
    body: str,
    html_body: str | None = None,
    sender_name: str = "",
    idempotency_key: str | None = None,
) -> dict:
    recipients = _parse_recipients(to)
    dedupe_key, time_boxed = _compute_dedupe_key(
        user_id, recipients, subject, body, html_body, idempotency_key
    )

    with get_conn() as conn:
        with conn.cursor() as cur:
            if time_boxed:
                cur.execute(
                    """
                    SELECT gmail_message_id
                    FROM send_logs
                    WHERE user_id = %s
                      AND request_key = %s
                      AND created_at > NOW() - (%s * INTERVAL '1 second')
                    ORDER BY created_at DESC
                    LIMIT 1
                    """,
                    (user_id, dedupe_key, DEDUPE_WINDOW_SECONDS),
                )
            else:
                cur.execute(
                    """
                    SELECT gmail_message_id
                    FROM send_logs
                    WHERE user_id = %s AND request_key = %s
                    ORDER BY created_at DESC
                    LIMIT 1
                    """,
                    (user_id, dedupe_key),
                )
            dup = cur.fetchone()
            if dup:
                raise HTTPException(
                    409,
                    "This email was just sent. Wait a moment before sending again to avoid duplicates.",
                )

    creds, gmail_email = _load_refreshed_credentials(user_id)
    raw_mime = _build_mime_message(
        sender_email=gmail_email,
        sender_name=sender_name,
        recipients=recipients,
        subject=subject,
        body=body,
        html_body=html_body,
    )

    try:
        service = build("gmail", "v1", credentials=creds, cache_discovery=False)
        res = service.users().messages().send(userId="me", body={"raw": raw_mime}).execute()
    except HttpError as exc:
        status_code = getattr(exc.resp, "status", 502)
        err_text = str(exc)
        logger.warning("Gmail API HttpError status=%s user_id=%s", status_code, user_id)

        if status_code == 401:
            _mark_connection_error(user_id, "revoked", "Gmail rejected access token.")
            raise HTTPException(
                401,
                "Your Gmail authorization expired or was revoked. Please reconnect Gmail in Settings.",
            ) from exc
        if status_code == 403 and any(
            k in err_text for k in ("rateLimitExceeded", "userRateLimitExceeded", "dailyLimitExceeded")
        ):
            raise HTTPException(
                429,
                "Gmail sending quota or rate limit exceeded. Please try again later.",
            ) from exc
        if status_code == 403:
            raise HTTPException(
                403,
                "Insufficient Gmail permissions to send email. Reconnect Gmail and grant send permission.",
            ) from exc
        if status_code == 429:
            raise HTTPException(
                429,
                "Gmail sending quota exceeded. Please try again later.",
            ) from exc
        raise HTTPException(502, "Gmail API could not deliver the email. Please try again.") from exc
    except Exception as exc:
        logger.error("Gmail API unexpected error user_id=%s: %s", user_id, type(exc).__name__)
        raise HTTPException(502, "Failed to reach Gmail API. Please try again.") from exc

    msg_id = str(res.get("id") or "")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO send_logs (id, user_id, request_key, gmail_message_id, recipient)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (str(uuid.uuid4()), user_id, dedupe_key, msg_id, ", ".join(recipients)),
            )

    return {
        "ok": True,
        "from": gmail_email,
        "to": recipients,
        "message_id": msg_id,
    }
