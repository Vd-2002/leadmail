import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from fastapi import HTTPException, Request

SESSION_COOKIE_NAME = "leadmail_session"
SESSION_TTL_SECONDS = 60 * 60 * 24 * 14  # 14 days
PBKDF2_ITERATIONS = 260_000


def _require_master_key() -> bytes:
    raw = (os.getenv("TOKEN_ENCRYPTION_KEY") or "").strip()
    if len(raw) < 16:
        raise HTTPException(
            500,
            "TOKEN_ENCRYPTION_KEY is missing or too short (minimum 16 characters).",
        )
    return raw.encode("utf-8")


def _derive_key(info: bytes, salt: bytes) -> bytes:
    master = _require_master_key()
    return HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        info=info,
    ).derive(master)


def _session_signing_key() -> bytes:
    auth_secret = (os.getenv("AUTH_SECRET") or "").strip()
    if auth_secret:
        return hashlib.sha256(auth_secret.encode("utf-8")).digest()
    return _derive_key(b"leadmail-session-signing", b"leadmail-session-salt-v1")


def encrypt_token(plaintext: str, user_id: str) -> str:
    if not plaintext:
        raise ValueError("Cannot encrypt empty token")
    key = _derive_key(b"leadmail-gmail-refresh-token", b"leadmail-token-salt-v1")
    nonce = os.urandom(12)
    aesgcm = AESGCM(key)
    ct = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), user_id.encode("utf-8"))
    return "v1:" + base64.urlsafe_b64encode(nonce + ct).decode("ascii")


def decrypt_token(ciphertext: str, user_id: str) -> str:
    if not ciphertext or not ciphertext.startswith("v1:"):
        raise ValueError("Invalid encrypted token format")
    key = _derive_key(b"leadmail-gmail-refresh-token", b"leadmail-token-salt-v1")
    blob = base64.urlsafe_b64decode(ciphertext[3:].encode("ascii"))
    if len(blob) < 13:
        raise ValueError("Corrupted encrypted token")
    nonce, ct = blob[:12], blob[12:]
    aesgcm = AESGCM(key)
    plain = aesgcm.decrypt(nonce, ct, user_id.encode("utf-8"))
    return plain.decode("utf-8")


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return (
        f"pbkdf2_sha256${PBKDF2_ITERATIONS}$"
        f"{base64.urlsafe_b64encode(salt).decode('ascii')}$"
        f"{base64.urlsafe_b64encode(dk).decode('ascii')}"
    )


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iters_s, salt_b64, dk_b64 = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iters = int(iters_s)
        salt = base64.urlsafe_b64decode(salt_b64.encode("ascii"))
        expected = base64.urlsafe_b64decode(dk_b64.encode("ascii"))
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def create_session_token(user_id: str, email: str) -> str:
    payload = {
        "uid": user_id,
        "email": email,
        "iat": int(time.time()),
        "exp": int(time.time()) + SESSION_TTL_SECONDS,
        "jti": secrets.token_hex(8),
    }
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(_session_signing_key(), body.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{body}.{sig_b64}"


def verify_session_token(token: str) -> dict | None:
    if not token or "." not in token:
        return None
    try:
        body, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(_session_signing_key(), body.encode("ascii"), hashlib.sha256).digest()
        padded_sig = sig_b64 + "=" * (-len(sig_b64) % 4)
        actual_sig = base64.urlsafe_b64decode(padded_sig.encode("ascii"))
        if not hmac.compare_digest(actual_sig, expected_sig):
            return None
        padded_body = body + "=" * (-len(body) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded_body.encode("ascii")).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        if not payload.get("uid"):
            return None
        return payload
    except Exception:
        return None


def extract_session_token(request: Request) -> str | None:
    cookie_tok = request.cookies.get(SESSION_COOKIE_NAME)
    if cookie_tok:
        return cookie_tok
    auth_hdr = request.headers.get("authorization") or ""
    if auth_hdr.lower().startswith("bearer "):
        return auth_hdr[7:].strip()
    return None


def is_https_request(request: Request) -> bool:
    proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    if proto:
        return proto == "https"
    return request.url.scheme == "https"


def hash_state(state: str) -> str:
    return hashlib.sha256(state.encode("utf-8")).hexdigest()
