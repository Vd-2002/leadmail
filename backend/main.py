import io, json, os, re, smtplib, ssl
from contextlib import contextmanager
from email.message import EmailMessage
from email.utils import formataddr
from urllib.parse import urlparse

import anthropic
import httpx
import pandas as pd
from bs4 import BeautifulSoup
from dotenv import load_dotenv
from ddgs import DDGS
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

load_dotenv()
app = FastAPI(title="LeadMail API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
FREE_MAIL = {"gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "rediffmail.com", "proton.me"}
NAME_HINTS = ("company", "business", "organization", "organisation", "firm", "name", "client", "shop")
ADDR_HINTS = ("address", "city", "location", "area", "state", "place")
WEB_HINTS = ("website", "web site", "homepage", "url", "site")
BROWSER_UA = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
}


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
    return {"columns": list(df.columns), "total": len(leads),
            "with_email": sum(1 for l in leads if l["email"]), "leads": leads}


# ---------- 2. Web research ----------
def fetch_site_summary(url: str):
    """Returns (summary_text, status) where status is ok | blocked | unreachable."""
    try:
        r = httpx.get(url, headers=BROWSER_UA, timeout=10, follow_redirects=True)
    except Exception:
        return "", "unreachable"
    if r.status_code in (401, 403, 429, 503):
        return "", "blocked"  # bot protection (Cloudflare etc.)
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
        return "", "blocked"  # empty page, usually JS-only or protected
    return f"TITLE: {title}\nDESCRIPTION: {desc}\nTEXT: {body}", "ok"


def research(lead: dict) -> dict:
    # The business's OWN website comes only from trusted sources, never from a random search hit.
    site_url, site_source = None, None
    domain = lead["email"].split("@")[-1].lower() if lead.get("email") else ""
    if lead.get("website"):
        site_url, site_source = lead["website"], "spreadsheet"
    elif domain and domain not in FREE_MAIL:
        site_url, site_source = f"https://{domain}", "email domain"

    site_info, site_status = "", "none"
    if site_url:
        site_info, site_status = fetch_site_summary(site_url)

    # Web search is only supporting context and is clearly marked unverified.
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

    return {"query": query, "site_url": site_url, "site_source": site_source, "site_status": site_status,
            "has_website": site_status == "ok", "snippets": snippets, "site_info": site_info}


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
        raise HTTPException(500, "ANTHROPIC_API_KEY missing in backend/.env")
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


@app.post("/api/generate")
def generate(req: GenerateReq):
    lead = req.lead
    info = research(lead)
    cfg = merged_sender_config(req.sender)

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


# ---------- 4. Sender settings + SMTP ----------
SETTINGS_PATH = os.path.join(os.path.dirname(__file__), "settings.json")


def safe_port(val, default: int = 587) -> int:
    try:
        p = int(str(val).strip())
        return p if 1 <= p <= 65535 else default
    except (TypeError, ValueError):
        return default


def load_saved_settings() -> dict:
    if not os.path.exists(SETTINGS_PATH):
        return {}
    try:
        with open(SETTINGS_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_settings_file(data: dict):
    with open(SETTINGS_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def merged_sender_config(override: dict | None = None) -> dict:
    e = os.getenv
    saved = load_saved_settings()
    ov = override or {}

    def pick(key: str, env_key: str, default: str = "") -> str:
        for src in (ov, saved):
            val = src.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()
        return (e(env_key) or "").strip() or default

    smtp_pass = ""
    for src_pass in (ov.get("smtp_pass"), saved.get("smtp_pass"), e("SMTP_PASS")):
        if isinstance(src_pass, str) and src_pass:
            smtp_pass = src_pass
            break

    raw_port = ov.get("smtp_port") or saved.get("smtp_port") or e("SMTP_PORT")
    return {
        "sender_name": pick("sender_name", "SENDER_NAME"),
        "smtp_user": pick("smtp_user", "SMTP_USER"),
        "smtp_pass": smtp_pass,
        "smtp_host": pick("smtp_host", "SMTP_HOST", "smtp.gmail.com"),
        "smtp_port": safe_port(raw_port, 587),
        "sender_company": pick("sender_company", "SENDER_COMPANY"),
        "sender_tagline": pick("sender_tagline", "SENDER_TAGLINE"),
        "sender_services": pick("sender_services", "SENDER_SERVICES"),
        "sender_website": pick("sender_website", "SENDER_WEBSITE"),
        "sender_phone": pick("sender_phone", "SENDER_PHONE"),
    }


def public_settings_view() -> dict:
    saved = load_saved_settings()
    cfg = merged_sender_config()
    return {
        "sender_name": cfg["sender_name"],
        "smtp_user": cfg["smtp_user"],
        "smtp_host": cfg["smtp_host"],
        "smtp_port": cfg["smtp_port"],
        "sender_company": cfg["sender_company"],
        "sender_tagline": cfg["sender_tagline"],
        "sender_services": cfg["sender_services"],
        "sender_website": cfg["sender_website"],
        "sender_phone": cfg["sender_phone"],
        "has_password": bool(cfg["smtp_pass"]),
        "source": "saved" if saved else ("env" if os.getenv("SMTP_USER") else "none"),
    }


class SettingsReq(BaseModel):
    sender_name: str = ""
    smtp_user: str = ""
    smtp_pass: str = ""
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int | str = 587
    sender_company: str = ""
    sender_tagline: str = ""
    sender_services: str = ""
    sender_website: str = ""
    sender_phone: str = ""


@app.get("/api/settings")
def get_settings():
    return public_settings_view()


@app.post("/api/settings")
def save_settings(req: SettingsReq):
    existing = load_saved_settings()
    smtp_user = req.smtp_user.strip()
    smtp_pass = req.smtp_pass
    # Keep previously saved password if user updates other fields without re-entering it
    if not smtp_pass and existing.get("smtp_pass") and smtp_user == existing.get("smtp_user", ""):
        smtp_pass = existing["smtp_pass"]

    payload = {
        "sender_name": req.sender_name.strip(),
        "smtp_user": smtp_user,
        "smtp_pass": smtp_pass,
        "smtp_host": req.smtp_host.strip() or "smtp.gmail.com",
        "smtp_port": safe_port(req.smtp_port, 587),
        "sender_company": req.sender_company.strip(),
        "sender_tagline": req.sender_tagline.strip(),
        "sender_services": req.sender_services.strip(),
        "sender_website": req.sender_website.strip(),
        "sender_phone": req.sender_phone.strip(),
    }
    save_settings_file(payload)
    return public_settings_view()


@app.delete("/api/settings")
def reset_settings():
    if os.path.exists(SETTINGS_PATH):
        os.remove(SETTINGS_PATH)
    return public_settings_view()


class SendReq(BaseModel):
    to: str
    subject: str
    body: str
    sender_name: str | None = None
    smtp_user: str | None = None
    smtp_pass: str | None = None
    smtp_host: str | None = None
    smtp_port: int | str | None = None


class TestSmtpReq(BaseModel):
    smtp_user: str = ""
    smtp_pass: str = ""
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int | str = 587


def resolve_smtp(req):
    cfg = merged_sender_config({
        "sender_name": getattr(req, "sender_name", None) or "",
        "smtp_user": getattr(req, "smtp_user", None) or "",
        "smtp_pass": getattr(req, "smtp_pass", None) or "",
        "smtp_host": getattr(req, "smtp_host", None) or "",
        "smtp_port": getattr(req, "smtp_port", None),
    })
    if not (cfg["smtp_user"] and cfg["smtp_pass"]):
        raise HTTPException(400, "Sender email & password missing. Please configure them in Settings.")
    return cfg


@contextmanager
def smtp_connection(host: str, port: int, user: str, password: str):
    ctx = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=15, context=ctx) as s:
            s.login(user, password)
            yield s
    else:
        with smtplib.SMTP(host, port, timeout=15) as s:
            s.starttls(context=ctx)
            s.login(user, password)
            yield s


@app.post("/api/test-smtp")
def test_smtp(req: TestSmtpReq):
    cfg = resolve_smtp(req)
    try:
        with smtp_connection(cfg["smtp_host"], cfg["smtp_port"], cfg["smtp_user"], cfg["smtp_pass"]):
            pass
    except Exception as ex:
        raise HTTPException(502, f"SMTP connection failed: {ex}")
    return {"ok": True, "email": cfg["smtp_user"]}


@app.post("/api/send")
def send(req: SendReq):
    to_addr = (req.to or "").strip()
    if not to_addr:
        raise HTTPException(400, "Recipient email is missing.")
    cfg = resolve_smtp(req)
    sender_name = cfg["sender_name"]
    smtp_user = cfg["smtp_user"]

    m = EmailMessage()
    m["From"] = formataddr((sender_name, smtp_user)) if sender_name else smtp_user
    m["Reply-To"] = smtp_user
    m["To"] = to_addr
    m["Subject"] = req.subject
    m.set_content(req.body)
    try:
        with smtp_connection(cfg["smtp_host"], cfg["smtp_port"], smtp_user, cfg["smtp_pass"]) as s:
            s.send_message(m)
    except Exception as ex:
        raise HTTPException(502, f"SMTP error: {ex}")
    return {"ok": True, "from": smtp_user}