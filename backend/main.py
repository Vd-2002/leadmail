import io
import json
import logging
import os
import re
import sys
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import quote, urlparse

_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

import anthropic
import httpx
import pandas as pd
from bs4 import BeautifulSoup
from ddgs import DDGS
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

load_dotenv()

from db import get_conn, init_db  # noqa: E402
from gmail_oauth import (  # noqa: E402
    build_google_auth_url,
    complete_google_callback,
    consume_oauth_state,
    disconnect_google,
    get_google_status,
    send_gmail_message,
    test_gmail_connection,
)
from google_login import (  # noqa: E402
    build_google_login_url,
    complete_google_login,
    consume_login_exchange_code,
    consume_login_state,
    create_login_exchange_code,
)
from security import (  # noqa: E402
    SESSION_COOKIE_NAME,
    SESSION_TTL_SECONDS,
    create_session_token,
    extract_session_token,
    hash_password,
    is_https_request,
    verify_password,
    verify_session_token,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("leadmail")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        init_db()
    except Exception as exc:
        logger.warning("Startup DB initialization skipped or failed: %s", exc)
    yield


app = FastAPI(title="LeadMail API", lifespan=lifespan)


def _allowed_origins() -> list[str]:
    origins = []
    frontend_url = (os.getenv("FRONTEND_URL") or "").strip().rstrip("/")
    if frontend_url:
        origins.append(frontend_url)
    extra = (os.getenv("CORS_ORIGINS") or "").strip()
    for item in extra.split(","):
        cleaned = item.strip().rstrip("/")
        if cleaned and cleaned not in origins:
            origins.append(cleaned)
    if not origins or any("localhost" in o or "127.0.0.1" in o for o in origins):
        for local in ("http://localhost:3000", "http://127.0.0.1:3000"):
            if local not in origins:
                origins.append(local)
    return origins


app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
STRICT_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")
FREE_MAIL = {"gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "rediffmail.com", "proton.me"}
NAME_HINTS = ("company", "business", "organization", "organisation", "firm", "name", "client", "shop")
ADDR_HINTS = ("address", "city", "location", "area", "state", "place")
WEB_HINTS = ("website", "web site", "homepage", "url", "site")
BROWSER_UA = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
}


def get_frontend_url() -> str:
    return (os.getenv("FRONTEND_URL") or "http://localhost:3000").strip().rstrip("/")


# ---------- Auth helpers ----------
def _set_session_cookie(response: Response, request: Request, user_id: str, email: str):
    token = create_session_token(user_id, email)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        secure=is_https_request(request),
        path="/",
    )


def get_optional_user(request: Request) -> dict | None:
    token = extract_session_token(request)
    if not token:
        return None
    payload = verify_session_token(token)
    if not payload:
        return None
    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id, email, name, created_at FROM users WHERE id = %s",
                    (payload["uid"],),
                )
                return cur.fetchone()
    except HTTPException:
        return None


def get_current_user(request: Request) -> dict:
    token = extract_session_token(request)
    if not token:
        raise HTTPException(401, "Please sign in to your LeadMail account.")
    payload = verify_session_token(token)
    if not payload:
        raise HTTPException(401, "Your session expired. Please sign in again.")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, email, name, created_at FROM users WHERE id = %s",
                (payload["uid"],),
            )
            user = cur.fetchone()
    if not user:
        raise HTTPException(401, "Account not found. Please sign in again.")
    return user


# ---------- Health & Auth endpoints ----------
@app.get("/api/health")
def health():
    return {
        "ok": True,
        "database_configured": bool((os.getenv("DATABASE_URL") or "").strip()),
        "google_oauth_configured": bool(
            (os.getenv("GOOGLE_CLIENT_ID") or "").strip()
            and (os.getenv("GOOGLE_CLIENT_SECRET") or "").strip()
            and (os.getenv("GOOGLE_REDIRECT_URI") or "").strip()
        ),
    }


class RegisterReq(BaseModel):
    email: str
    password: str
    name: str = ""


class LoginReq(BaseModel):
    email: str
    password: str


@app.post("/api/auth/register")
def register(req: RegisterReq, request: Request, response: Response):
    email = (req.email or "").strip().lower()
    name = (req.name or "").strip()
    password = req.password or ""
    if not STRICT_EMAIL_RE.match(email):
        raise HTTPException(400, "Please enter a valid email address.")
    if len(password) < 8:
        raise HTTPException(400, "Password must be at least 8 characters.")

    user_id = str(uuid.uuid4())
    pw_hash = hash_password(password)

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM users WHERE email = %s", (email,))
            if cur.fetchone():
                raise HTTPException(409, "An account with this email already exists.")
            cur.execute(
                """
                INSERT INTO users (id, email, name, password_hash)
                VALUES (%s, %s, %s, %s)
                RETURNING id, email, name
                """,
                (user_id, email, name, pw_hash),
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

    _set_session_cookie(response, request, user["id"], user["email"])
    return {"user": user}


@app.post("/api/auth/login")
def login(req: LoginReq, request: Request, response: Response):
    email = (req.email or "").strip().lower()
    password = req.password or ""
    if not email or not password:
        raise HTTPException(400, "Email and password are required.")

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, email, name, password_hash, auth_provider FROM users WHERE email = %s",
                (email,),
            )
            user = cur.fetchone()

    if user and not user.get("password_hash") and user.get("auth_provider") == "google":
        raise HTTPException(
            401,
            "This account uses Google Sign-In. Click 'Continue with Google' to sign in.",
        )

    if not user or not verify_password(password, user["password_hash"] or ""):
        raise HTTPException(401, "Invalid email or password.")

    _set_session_cookie(response, request, user["id"], user["email"])
    return {"user": {"id": user["id"], "email": user["email"], "name": user["name"]}}


@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="lax",
        secure=is_https_request(request),
    )
    return {"ok": True}


@app.get("/api/auth/me")
def auth_me(user: dict = Depends(get_current_user)):
    return {
        "user": {
            "id": user["id"],
            "email": user["email"],
            "name": user["name"],
        }
    }


# ---------- Google Sign-In (OpenID Connect) endpoints ----------
class ExchangeReq(BaseModel):
    code: str


@app.get("/api/auth/google/login")
def google_login_start(mode: str = Query(default="redirect")):
    auth_url = build_google_login_url()
    if mode == "json":
        return {"authorization_url": auth_url}
    return RedirectResponse(url=auth_url, status_code=302)


@app.get("/api/auth/google/login/callback")
def google_login_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
):
    frontend = get_frontend_url()

    def redirect_error(reason: str) -> RedirectResponse:
        return RedirectResponse(
            url=f"{frontend}/?auth_error={quote(reason)}",
            status_code=302,
        )

    state_row = consume_login_state(state or "")

    if error:
        if error == "access_denied":
            return redirect_error("cancelled")
        return redirect_error("oauth_failed")

    if not code or not state_row:
        return redirect_error("invalid_state")

    try:
        user = complete_google_login(code=code, state_row=state_row)
        exchange_code = create_login_exchange_code(user["id"])
    except ValueError as exc:
        return redirect_error(str(exc))
    except HTTPException:
        return redirect_error("server_error")
    except Exception as exc:
        logger.error("Unexpected Google login callback error: %s", type(exc).__name__)
        return redirect_error("server_error")

    resp = RedirectResponse(url=f"{frontend}/?login_code={quote(exchange_code)}", status_code=302)
    _set_session_cookie(resp, request, user["id"], user["email"])
    return resp


@app.post("/api/auth/google/exchange")
def google_login_exchange(req: ExchangeReq, request: Request, response: Response):
    user = consume_login_exchange_code((req.code or "").strip())
    if not user:
        raise HTTPException(401, "Google sign-in session expired. Please try again.")
    _set_session_cookie(response, request, user["id"], user["email"])
    return {"user": user}


# ---------- Google OAuth 2.0 endpoints (Connect Gmail) ----------
@app.get("/api/auth/google")
def google_auth_start(
    mode: str = Query(default="redirect"),
    user: dict = Depends(get_current_user),
):
    auth_url = build_google_auth_url(user["id"])
    if mode == "json":
        return {"authorization_url": auth_url}
    return RedirectResponse(url=auth_url, status_code=302)


@app.get("/api/auth/google/callback")
def google_auth_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
):
    frontend = get_frontend_url()

    def redirect_error(reason: str) -> RedirectResponse:
        return RedirectResponse(
            url=f"{frontend}/?tab=settings&gmail_error={quote(reason)}",
            status_code=302,
        )

    state_row = consume_oauth_state(state or "")

    if error:
        if error == "access_denied":
            return redirect_error("cancelled")
        return redirect_error("oauth_failed")

    if not code or not state_row:
        return redirect_error("invalid_state")

    # If session cookie is present on callback (same-origin), ensure it matches the user who started OAuth.
    session_user = get_optional_user(request)
    if session_user and session_user["id"] != state_row["user_id"]:
        return redirect_error("session_mismatch")

    try:
        complete_google_callback(code=code, state_row=state_row)
    except ValueError as exc:
        return redirect_error(str(exc))
    except HTTPException:
        return redirect_error("server_error")
    except Exception as exc:
        logger.error("Unexpected OAuth callback error: %s", type(exc).__name__)
        return redirect_error("server_error")

    return RedirectResponse(url=f"{frontend}/?tab=settings&gmail=connected", status_code=302)


@app.get("/api/auth/google/status")
def google_auth_status(user: dict = Depends(get_current_user)):
    return get_google_status(user["id"])


@app.delete("/api/auth/google/disconnect")
def google_auth_disconnect(user: dict = Depends(get_current_user)):
    return disconnect_google(user["id"])


@app.post("/api/auth/google/test")
def google_auth_test(user: dict = Depends(get_current_user)):
    return test_gmail_connection(user["id"])


# ---------- helpers ----------
def pick_column(cols, hints):
    for h in hints:
        for c in cols:
            if h in str(c).lower():
                return c
    return None


def normalize_url(u):
    """Return a clean https URL, or None if the cell is empty / a scraper placeholder."""
    u = (u or "").strip()
    if not u or "in progress" in u.lower() or " " in u or "." not in u:
        return None
    if not u.startswith(("http://", "https://")):
        u = "https://" + u
    return u


# ---------- 1. Upload + email detection ----------
@app.post("/api/upload")
async def upload(file: UploadFile = File(...)):
    raw = await file.read()
    try:
        if file.filename.lower().endswith(".csv"):
            df = pd.read_csv(io.BytesIO(raw), dtype=str)
        else:
            df = pd.read_excel(io.BytesIO(raw), dtype=str)
    except Exception as e:
        raise HTTPException(400, f"Could not read file: {e}")

    df = df.fillna("")
    name_col = pick_column(df.columns, NAME_HINTS)
    addr_col = pick_column(df.columns, ADDR_HINTS)
    web_col = pick_column(df.columns, WEB_HINTS)
    leads = []
    for i, row in df.iterrows():
        cells = {str(k): str(v).strip() for k, v in row.items()}
        emails = EMAIL_RE.findall(" ".join(cells.values()))  # scans EVERY cell
        leads.append({
            "id": int(i),
            "name": cells.get(name_col, "") if name_col else "",
            "address": cells.get(addr_col, "") if addr_col else "",
            "website": normalize_url(cells.get(web_col, "")) if web_col else None,
            "email": emails[0] if emails else "",
            "raw": cells,
        })
    return {
        "columns": list(df.columns),
        "total": len(leads),
        "with_email": sum(1 for l in leads if l["email"]),
        "leads": leads,
    }


# ---------- 2. Web research ----------
def fetch_site_summary(url: str):
    """Returns (summary_text, status) where status is ok | blocked | unreachable."""
    try:
        r = httpx.get(url, headers=BROWSER_UA, timeout=10, follow_redirects=True)
    except Exception:
        return "", "unreachable"
    if r.status_code in (401, 403, 429, 503):
        return "", "blocked"
    if r.status_code >= 400:
        return "", "unreachable"
    soup = BeautifulSoup(r.text, "html.parser")
    for t in soup(["script", "style", "noscript"]):
        t.decompose()
    title = soup.title.string.strip() if soup.title and soup.title.string else ""
    meta = soup.find("meta", attrs={"name": "description"})
    desc = meta["content"].strip() if meta and meta.get("content") else ""
    body = " ".join(soup.get_text(" ").split())[:1500]
    if not (title or desc or body):
        return "", "blocked"
    return f"TITLE: {title}\nDESCRIPTION: {desc}\nTEXT: {body}", "ok"


def research(lead: dict) -> dict:
    site_url, site_source = None, None
    domain = lead["email"].split("@")[-1].lower() if lead.get("email") else ""
    if lead.get("website"):
        site_url, site_source = lead["website"], "spreadsheet"
    elif domain and domain not in FREE_MAIL:
        site_url, site_source = f"https://{domain}", "email domain"

    site_info, site_status = "", "none"
    if site_url:
        site_info, site_status = fetch_site_summary(site_url)

    name = (lead.get("name") or "").strip()
    host = urlparse(site_url).netloc.replace("www.", "") if site_url else ""
    query = f'"{name}" {host}'.strip() if host else " ".join(x for x in [name, lead.get("address")] if x).strip()
    results = []
    try:
        with DDGS() as d:
            if query:
                results = list(d.text(query, max_results=5))
    except Exception:
        pass
    snippets = "\n".join(f"- {r.get('title','')}: {r.get('body','')} ({r.get('href','')})" for r in results)

    return {
        "query": query,
        "site_url": site_url,
        "site_source": site_source,
        "site_status": site_status,
        "has_website": site_status == "ok",
        "snippets": snippets,
        "site_info": site_info,
    }


# ---------- 3. Needs detection + email writing ----------
SYSTEM = """You are a senior B2B outreach copywriter for {company} ({tagline}), run by {sender}.
Services offered: {services}.
Given a lead's spreadsheet row and web research, you must:
1. Infer the business type and what they most likely need (no website / outdated site / no online store / no CRM or inventory tooling / weak social & SEO / manual processes -> automation). Only claim things supported by VERIFIED information.
2. Pick the ONE or TWO most relevant services. Do not pitch everything.
3. Write a short (110-160 words), warm, specific, non-spammy email. Mention one concrete observation about THEIR business. End with one low-friction CTA (a 15-minute call or a reply).

TRUST RULES (very important):
- VERIFIED sources: the spreadsheet row, and the lead's own website text when its STATUS is ok.
- Web search results are UNVERIFIED. Use one only if it clearly refers to the same business (the name AND the location or website match). Property listings, directories and pages about a different business or person must be ignored.
- If the website could not be read and the row gives little detail, do NOT guess what the business does. Set confidence to "low", keep the email general, and use the row's own category if it has one.
- Never claim a business lacks a website or online presence when a website URL is given in the row.

Return ONLY valid JSON with keys:
detected_business_type, detected_needs (array of strings), recommended_services (array), confidence ("low"|"medium"|"high"),
subject, preview_text, greeting, body (plain text, paragraphs separated by \\n\\n, no greeting or signature), cta, signature,
observation (the one specific fact about the business that you used, or "none"),
evidence (the exact words from a VERIFIED source that support it, or "none")."""


class GenerateReq(BaseModel):
    lead: dict
    extra_instructions: str = ""
    sender: dict | None = None


def client():
    key = os.getenv("ANTHROPIC_API_KEY")
    if not key:
        raise HTTPException(500, "ANTHROPIC_API_KEY missing in backend environment")
    return anthropic.Anthropic(api_key=key)


def call_llm(system: str, user: str) -> str:
    """Uses Gemini if GEMINI_API_KEY is set, otherwise falls back to Anthropic."""
    gkey = os.getenv("GEMINI_API_KEY")
    if gkey:
        model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
        try:
            r = httpx.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": gkey},
                json={
                    "systemInstruction": {"parts": [{"text": system}]},
                    "contents": [{"role": "user", "parts": [{"text": user}]}],
                    "generationConfig": {
                        "responseMimeType": "application/json",
                        "maxOutputTokens": 2500,
                    },
                },
                timeout=60,
            )
        except httpx.HTTPError as ex:
            raise HTTPException(502, f"Could not reach Gemini: {ex}")
        if r.status_code != 200:
            raise HTTPException(502, f"Gemini error: {r.text[:300]}")
        try:
            return r.json()["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError):
            raise HTTPException(502, "Gemini returned an empty response, try again")

    msg = client().messages.create(
        model=os.getenv("ANTHROPIC_MODEL", "claude-sonnet-5-5"),
        max_tokens=1200,
        system=system,
        messages=[{"role": "user", "content": user}],
    )
    return "".join(b.text for b in msg.content if b.type == "text")


STATUS_NOTE = {
    "ok": "Website was read successfully (verified).",
    "blocked": "The website exists but blocked automated reading, so its content is UNKNOWN. Do not guess it.",
    "unreachable": "The website could not be reached, so its content is UNKNOWN. Do not guess it.",
    "none": "No website URL is known for this business.",
}


def _load_user_settings_row(user_id: str) -> dict:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT sender_name, sender_company, sender_tagline,
                       sender_services, sender_website, sender_phone
                FROM user_settings
                WHERE user_id = %s
                """,
                (user_id,),
            )
            return cur.fetchone() or {}


def _merged_sender_profile(user_id: str | None, override: dict | None = None) -> dict:
    e = os.getenv
    saved = _load_user_settings_row(user_id) if user_id else {}
    ov = override or {}

    def pick(key: str, env_key: str) -> str:
        for src in (ov, saved):
            val = src.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()
        return (e(env_key) or "").strip()

    return {
        "sender_name": pick("sender_name", "SENDER_NAME"),
        "sender_company": pick("sender_company", "SENDER_COMPANY"),
        "sender_tagline": pick("sender_tagline", "SENDER_TAGLINE"),
        "sender_services": pick("sender_services", "SENDER_SERVICES"),
        "sender_website": pick("sender_website", "SENDER_WEBSITE"),
        "sender_phone": pick("sender_phone", "SENDER_PHONE"),
    }


@app.post("/api/generate")
def generate(req: GenerateReq, request: Request):
    lead = req.lead
    info = research(lead)
    session_user = get_optional_user(request)
    cfg = _merged_sender_profile(session_user["id"] if session_user else None, req.sender)

    sender_name = cfg["sender_name"]
    sender_company = cfg["sender_company"]
    sender_tagline = cfg["sender_tagline"]
    sender_services = cfg["sender_services"]
    sender_website = cfg["sender_website"]
    sender_phone = cfg["sender_phone"]

    system = SYSTEM.format(
        company=sender_company,
        tagline=sender_tagline,
        sender=sender_name,
        services=sender_services,
    )
    user = (
        f"LEAD ROW (verified): {json.dumps(lead.get('raw', {}), ensure_ascii=False)}\n"
        f"NAME: {lead.get('name')}\nADDRESS: {lead.get('address')}\nEMAIL: {lead.get('email')}\n\n"
        f"WEBSITE URL: {info['site_url']} (source: {info['site_source']})\n"
        f"WEBSITE STATUS: {info['site_status']} - {STATUS_NOTE[info['site_status']]}\n"
        f"{info['site_info']}\n\n"
        f"WEB SEARCH RESULTS (UNVERIFIED, may be about a different business) for {info['query']}:\n"
        f"{info['snippets'] or 'none found'}\n\n"
        f"EXTRA INSTRUCTIONS: {req.extra_instructions or 'none'}"
    )

    text = call_llm(system, user)

    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip()
    match = re.search(r"\{.*\}", text, flags=re.S)
    try:
        data = json.loads(match.group(0) if match else text)
    except json.JSONDecodeError:
        raise HTTPException(502, "Model returned invalid JSON, try again")
    if isinstance(data, list) and data:
        data = data[0]
    if not isinstance(data, dict):
        raise HTTPException(502, "Model returned an unexpected format, try again")

    data.setdefault("detected_business_type", "Unknown")
    data.setdefault("detected_needs", [])
    data.setdefault("recommended_services", [])
    data.setdefault("confidence", "low")
    data.setdefault("subject", "")
    data.setdefault("preview_text", "")
    data.setdefault("greeting", f"Hi {lead.get('name') or 'there'},")
    data.setdefault("body", "")
    data.setdefault("observation", "none")
    data.setdefault("evidence", "none")
    if not data.get("signature"):
        data["signature"] = (
            f"{sender_name}\n{sender_company} | {sender_tagline}\n"
            f"{sender_website} | {sender_phone}"
        )

    data["research"] = {
        "site_url": info["site_url"],
        "site_source": info["site_source"],
        "site_status": info["site_status"],
        "has_website": info["has_website"],
        "search_query": info["query"],
        "snippets": info["snippets"],
        "site_excerpt": info["site_info"][:800],
    }
    return data


# ---------- 4. Per-user profile settings (PostgreSQL) ----------
class SettingsReq(BaseModel):
    sender_name: str = ""
    sender_company: str = ""
    sender_tagline: str = ""
    sender_services: str = ""
    sender_website: str = ""
    sender_phone: str = ""


@app.get("/api/settings")
def get_settings(user: dict = Depends(get_current_user)):
    profile = _merged_sender_profile(user["id"])
    saved = _load_user_settings_row(user["id"])
    return {
        **profile,
        "source": "saved" if saved else "default",
    }


@app.post("/api/settings")
def save_settings(req: SettingsReq, user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO user_settings (
                    user_id, sender_name, sender_company, sender_tagline,
                    sender_services, sender_website, sender_phone, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
                ON CONFLICT (user_id) DO UPDATE SET
                    sender_name = EXCLUDED.sender_name,
                    sender_company = EXCLUDED.sender_company,
                    sender_tagline = EXCLUDED.sender_tagline,
                    sender_services = EXCLUDED.sender_services,
                    sender_website = EXCLUDED.sender_website,
                    sender_phone = EXCLUDED.sender_phone,
                    updated_at = NOW()
                """,
                (
                    user["id"],
                    req.sender_name.strip(),
                    req.sender_company.strip(),
                    req.sender_tagline.strip(),
                    req.sender_services.strip(),
                    req.sender_website.strip(),
                    req.sender_phone.strip(),
                ),
            )
    return {
        **_merged_sender_profile(user["id"]),
        "source": "saved",
    }


@app.delete("/api/settings")
def reset_settings(user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM user_settings WHERE user_id = %s", (user["id"],))
    return {
        **_merged_sender_profile(user["id"]),
        "source": "default",
    }


# Backward-compatible endpoint alias: tests the current user's Gmail API connection.
@app.post("/api/test-smtp")
def test_smtp_compat(user: dict = Depends(get_current_user)):
    return test_gmail_connection(user["id"])


# ---------- 5. Gmail API Email Sending ----------
class SendReq(BaseModel):
    to: str | list[str]
    subject: str
    body: str
    html_body: str | None = None
    sender_name: str | None = None
    idempotency_key: str | None = None


@app.post("/api/send")
def send(req: SendReq, user: dict = Depends(get_current_user)):
    profile = _merged_sender_profile(user["id"])
    sender_name = (req.sender_name or "").strip() or profile["sender_name"] or user.get("name", "")
    return send_gmail_message(
        user_id=user["id"],
        to=req.to,
        subject=req.subject,
        body=req.body,
        html_body=req.html_body,
        sender_name=sender_name,
        idempotency_key=req.idempotency_key,
    )
